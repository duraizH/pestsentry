'use strict';
const Customer = require('../../models/Customer');
const { addMonths } = require('../../lib/dates');

// Canada's anti-spam law (CASL): marketing email needs express consent, or
// implied consent from a purchase in the last two years. Invoices, receipts
// and appointment reminders are transactional and are not covered by this.
const IMPLIED_MONTHS = 24;

/** Why this customer cannot get marketing email, or null when they can. */
function marketingBlock(c, now = new Date()) {
  if (!c.email) return 'no_email';
  if (c.archived) return 'archived';
  if (c.unsubscribedAt) return 'unsubscribed';
  const consent = c.consent || {};
  if (consent.status === 'express') return null;
  if (consent.status === 'implied') return consent.at && addMonths(consent.at, IMPLIED_MONTHS) > now ? null : 'consent_expired';
  return 'no_consent';
}

// An unsubscribe belongs to the email address, not to one customer record: it
// covers every record in the company with that address, archived ones included.
const optedOut = (orgId, email) => Customer.exists({ orgId, email, unsubscribedAt: { $ne: null } });
const optOut = (orgId, email) => Customer.updateMany({ orgId, email, unsubscribedAt: null }, { $set: { unsubscribedAt: new Date() } });

/** The same rule as a query, for counting and segmenting. */
const eligibleFilter = async (orgId, now = new Date()) => ({
  orgId,
  archived: false,
  email: { $type: 'string', $nin: ['', ...(await Customer.distinct('email', { orgId, unsubscribedAt: { $ne: null } }))] },
  unsubscribedAt: null,
  $or: [{ 'consent.status': 'express' }, { 'consent.status': 'implied', 'consent.at': { $gt: addMonths(now, -IMPLIED_MONTHS) } }],
});

/** A completed service or a payment starts (or renews) implied consent. Never downgrades express consent. */
function renewImplied(orgId, customerId, at, source) {
  if (!customerId) return null;
  return Customer.updateOne(
    { _id: customerId, orgId, 'consent.status': { $ne: 'express' }, $or: [{ 'consent.at': null }, { 'consent.at': { $lt: at } }] },
    { $set: { consent: { status: 'implied', at, source } } },
  );
}

module.exports = { IMPLIED_MONTHS, marketingBlock, eligibleFilter, optedOut, optOut, renewImplied };
