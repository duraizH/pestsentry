'use strict';
const router = require('express').Router();
const Campaign = require('../models/Campaign');
const Customer = require('../models/Customer');
const Message = require('../models/Message');
const AuditLog = require('../models/AuditLog');
const logger = require('../lib/logger');
const mailer = require('../lib/mailer');
const { badRequest, forbidden, notFound } = require('../lib/errors');
const { requireAdmin } = require('../middleware/auth');
const { mailLimiter } = require('../middleware/rateLimits');
const validate = require('../middleware/validate');
const s = require('../schemas');
const { eligibleFilter } = require('../services/messaging/consent');
const { audience } = require('../services/messaging/campaigns');
const { previewAutomations, runAutomations } = require('../services/messaging/automations');
const { assertCanSend, sendNow } = require('../services/messaging/send');
const { CAMPAIGN_TAGS, TAGS, assertTags, render } = require('../services/messaging/template');
const worker = require('../services/worker');

router.use(requireAdmin);
const kick = () => worker.tick().catch((err) => logger.error({ err }, 'worker kick failed'));

async function find(req) {
  const c = await Campaign.findOne({ _id: req.params.id, orgId: req.org._id });
  if (!c) throw notFound('Campaign not found');
  return c;
}
async function withStats(campaigns) {
  if (!campaigns.length) return [];
  const rows = await Message.aggregate([
    { $match: { orgId: campaigns[0].orgId, campaignId: { $in: campaigns.map((c) => c._id) } } },
    { $group: { _id: { c: '$campaignId', s: '$status' }, n: { $sum: 1 } } },
  ]);
  return campaigns.map((c) => {
    const stats = {};
    rows.filter((r) => r._id.c.equals(c._id)).forEach((r) => (stats[r._id.s] = r.n));
    return { ...(c.toObject ? c.toObject() : c), id: c._id.toString(), stats };
  });
}

router.get('/', async (req, res) => {
  const orgId = req.org._id;
  const allowed = await eligibleFilter(orgId);
  const [campaigns, reachable, total, unsubscribed, tags] = await Promise.all([
    Campaign.find({ orgId }).sort({ createdAt: -1 }).limit(100),
    Customer.countDocuments(allowed),
    Customer.countDocuments({ orgId, archived: false }),
    Customer.countDocuments({ orgId, archived: false, unsubscribedAt: { $ne: null } }),
    Customer.distinct('tags', { orgId, archived: false }),
  ]);
  res.json({
    campaigns: await withStats(campaigns), reachable, total, unsubscribed, segmentTags: tags.sort(), automations: req.org.automations,
    mergeTags: CAMPAIGN_TAGS.map((tag) => ({ tag, label: TAGS[tag] })), emailLive: mailer.live, hasAddress: !!req.org.address,
  });
});

router.post('/audience', validate(s.segment), async (req, res) => {
  const a = await audience(req.org, req.body);
  res.json({ count: a.customers.length, excluded: a.excluded, sample: a.customers.slice(0, 5).map((c) => c.name) });
});

const checkTags = (b) => {
  assertTags(b.subject, CAMPAIGN_TAGS);
  assertTags(b.body, CAMPAIGN_TAGS);
};
router.post('/campaigns', validate(s.campaign), async (req, res) => {
  checkTags(req.body);
  const c = await Campaign.create({ ...req.body, orgId: req.org._id, createdBy: req.user._id });
  res.status(201).json((await withStats([c]))[0]);
});
router.put('/campaigns/:id', validate(s.campaign), async (req, res) => {
  checkTags(req.body);
  const c = await Campaign.findOneAndUpdate({ _id: req.params.id, orgId: req.org._id, status: 'draft' }, { $set: req.body }, { new: true });
  if (!c) throw forbidden('Only drafts can be edited');
  res.json((await withStats([c]))[0]);
});
router.delete('/campaigns/:id', async (req, res) => {
  const gone = await Campaign.deleteOne({ _id: req.params.id, orgId: req.org._id, status: 'draft' });
  if (!gone.deletedCount) throw forbidden('Only drafts can be deleted');
  res.status(204).end();
});

// A copy to yourself, filled in with a sample customer.
router.post('/campaigns/:id/test', mailLimiter, async (req, res) => {
  const c = await find(req);
  if (!c.subject || !c.body) throw badRequest('Write a subject and a message first');
  const ctx = { org: req.org, customer: { name: req.user.name, type: 'residential' }, lastService: new Date() };
  const m = await sendNow({ org: req.org, user: req.user, kind: 'test', to: req.user.email, subject: `[Test] ${render(c.subject, ctx)}`, body: render(c.body, ctx) });
  res.json({ status: m.status, to: m.to, error: m.error });
});

router.post('/campaigns/:id/send', mailLimiter, validate(s.launchCampaign), async (req, res) => {
  const c = await find(req);
  if (!c.subject || !c.body) throw badRequest('Write a subject and a message first');
  assertCanSend(req.org, 'campaign');
  const a = await audience(req.org, c.segment);
  if (!a.customers.length) throw badRequest('Nobody in this audience can be emailed. Check consent on their customer pages.');
  const when = req.body.scheduledFor || new Date();
  // Never treat a mistyped date as "send now": a campaign cannot be called back.
  if (req.body.scheduledFor && when <= new Date()) throw badRequest('That time has already passed. Choose a later one, or leave it empty to send now.');
  const updated = await Campaign.findOneAndUpdate({ _id: c._id, status: 'draft' }, { $set: { status: 'scheduled', scheduledFor: when, recipients: a.customers.length } }, { new: true });
  if (!updated) throw badRequest('This campaign was already sent');
  await AuditLog.record(req.user, 'campaign.sent', { entity: 'Campaign', entityId: c._id, summary: `${c.name} (${a.customers.length} people)` });
  kick();
  res.json((await withStats([updated]))[0]);
});
router.post('/campaigns/:id/cancel', async (req, res) => {
  const c = await Campaign.findOneAndUpdate({ _id: req.params.id, orgId: req.org._id, status: 'scheduled' }, { $set: { status: 'draft' }, $unset: { scheduledFor: 1 } }, { new: true });
  if (!c) throw badRequest('This campaign has already started');
  res.json((await withStats([c]))[0]);
});

// Try the failed ones again. Interrupted sends are left out: they may have arrived.
router.post('/campaigns/:id/retry', mailLimiter, async (req, res) => {
  const c = await find(req);
  assertCanSend(req.org, 'campaign');
  const r = await Message.updateMany(
    { orgId: req.org._id, campaignId: c._id, status: 'failed', error: { $not: /^Interrupted/ } },
    { $set: { status: 'queued', attempts: 0, nextAttemptAt: new Date() }, $unset: { error: 1 } },
  );
  if (!r.modifiedCount) throw badRequest('Nothing to try again');
  c.status = 'sending';
  await c.save();
  kick();
  res.json((await withStats([c]))[0]);
});

// ---- automatic reminders ----------------------------------------------------------------
router.put('/automations', validate(s.automations), async (req, res) => {
  if (req.body.serviceDue.enabled) assertCanSend(req.org, 'marketing');
  req.org.automations = req.body;
  await req.org.save();
  await AuditLog.record(req.user, 'automations.updated', { entity: 'Organization', entityId: req.org._id });
  res.json({ automations: req.org.automations });
});
router.get('/automations/preview', async (req, res) => res.json({ items: await previewAutomations(req.org) }));
router.post('/automations/run', mailLimiter, async (req, res) => {
  const queued = await runAutomations(req.org);
  kick();
  res.json({ queued });
});

module.exports = router;
