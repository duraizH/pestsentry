'use strict';
const logger = require('../../lib/logger');
const Campaign = require('../../models/Campaign');
const Customer = require('../../models/Customer');
const Message = require('../../models/Message');
const Organization = require('../../models/Organization');
const { addMonths } = require('../../lib/dates');
const { eligibleFilter } = require('./consent');
const { lastServices } = require('./automations');
const { queueEmail } = require('./send');
const { render } = require('./template');

/** Customers in a segment who may legally be emailed, plus how many were left out. */
async function audience(org, segment = {}) {
  const base = { orgId: org._id, archived: false };
  if (segment.type) base.type = segment.type;
  if (segment.status) base.status = segment.status;
  if (segment.tag) base.tags = segment.tag;
  const allowed = await eligibleFilter(org._id);
  const [matching, eligible, last] = await Promise.all([
    Customer.find(base).select('_id').lean(),
    Customer.find({ ...base, ...allowed }).sort({ name: 1 }).lean(),
    lastServices(org._id),
  ]);
  const cutoff = segment.notServicedMonths ? addMonths(new Date(), -segment.notServicedMonths) : null;
  // "Not serviced in N months" means they had a service, and the last one was before the cutoff.
  const inWindow = (c) => !cutoff || (last.has(String(c._id)) && last.get(String(c._id)).date < cutoff);
  const seen = new Set();
  const customers = eligible.filter((c) => inWindow(c) && !seen.has(c.email) && seen.add(c.email));
  return { customers, last, excluded: matching.filter(inWindow).length - customers.length };
}

async function enqueue(campaign) {
  const org = await Organization.findById(campaign.orgId);
  const { customers, last } = await audience(org, campaign.segment);
  for (const customer of customers) {
    const ctx = { org, customer, lastService: last.get(String(customer._id))?.date };
    const base = { orgId: org._id, kind: 'campaign', campaignId: campaign._id, customerId: customer._id, to: customer.email, dedupeKey: `campaign:${campaign._id}:${customer._id}` };
    try {
      await queueEmail({ org, ...base, subject: render(campaign.subject, ctx), body: render(campaign.body, ctx) });
    } catch (err) {
      if (err.name !== 'ValidationError') throw err;
      // One person's message cannot be built (too long once filled in). Note it and carry on with the rest.
      await Message.create({ ...base, status: 'failed', byName: 'Automatic', subject: campaign.subject, error: 'The message is too long for this customer' }).catch((e) => { if (e.code !== 11000) throw e; });
    }
  }
  await Campaign.updateOne({ _id: campaign._id }, { $set: { enqueuedAt: new Date(), recipients: customers.length } });
}

/** Start campaigns whose time has come, resume interrupted ones, close finished ones. */
async function processCampaigns() {
  for (;;) {
    const now = new Date();
    const campaign = await Campaign.findOneAndUpdate(
      {
        $or: [
          { status: 'scheduled', scheduledFor: { $lte: now } },
          { status: 'sending', enqueuedAt: null, updatedAt: { $lt: new Date(now - 5 * 60000) } },
        ],
      },
      { $set: { status: 'sending' } },
      { new: true },
    );
    if (!campaign) break;
    // One company's trouble must not hold up everyone else's mail. It is picked up again in five minutes.
    await enqueue(campaign).catch((err) => logger.error({ err, campaignId: String(campaign._id) }, 'campaign could not be queued'));
  }
  for (const c of await Campaign.find({ status: 'sending', enqueuedAt: { $ne: null } })) {
    const waiting = await Message.exists({ orgId: c.orgId, campaignId: c._id, status: { $in: ['queued', 'sending'] } });
    if (!waiting) await Campaign.updateOne({ _id: c._id }, { $set: { status: 'sent', sentAt: new Date() } });
  }
}

module.exports = { audience, processCampaigns };
