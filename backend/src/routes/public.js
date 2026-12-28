'use strict';
const router = require('express').Router();
const Customer = require('../models/Customer');
const Invoice = require('../models/Invoice');
const Organization = require('../models/Organization');
const { notFound } = require('../lib/errors');
const { publicLimiter } = require('../middleware/rateLimits');
const { displayStatus } = require('../services/billing/invoices');
const { optOut } = require('../services/messaging/consent');
const { invoicePdf } = require('../services/billing/pdf');

// Pages a customer opens from an email. No login: the long random token is the key.
router.use(publicLimiter);
router.use((_req, res, next) => {
  res.set({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' });
  next();
});

async function find(token) {
  const inv = await Invoice.findOne({ token: String(token), status: { $ne: 'draft' } });
  if (!inv) throw notFound('This invoice link is not valid. Ask the company to send it again.');
  return inv;
}

router.get('/invoices/:token', async (req, res) => {
  const inv = await find(req.params.token);
  const org = await Organization.findById(inv.orgId);
  const o = inv.toObject();
  const pick = ['number', 'status', 'issueDate', 'dueDate', 'billTo', 'from', 'serviceAddress', 'items', 'subtotalCents', 'discountCents', 'taxLines', 'totalCents', 'paidCents', 'balanceCents', 'notes', 'paymentInstructions'];
  const status = displayStatus(o, org);
  res.json({
    ...Object.fromEntries(pick.map((k) => [k, o[k]])),
    displayStatus: ['overdue', 'paid', 'void', 'partial'].includes(status) ? status : 'open',
    payments: o.payments.map((p) => ({ date: p.date, amountCents: p.amountCents, method: p.method })),
  });
});

// Separate from the read, so the company previewing its own invoice does not count as a view.
router.post('/invoices/:token/viewed', async (req, res) => {
  await Invoice.updateOne({ token: String(req.params.token), status: { $ne: 'draft' }, viewedAt: null }, { $set: { viewedAt: new Date() } });
  res.status(204).end();
});

router.get('/invoices/:token/pdf', async (req, res) => {
  const inv = await find(req.params.token);
  res.type('application/pdf').set('Content-Disposition', `inline; filename="${inv.number}.pdf"`).send(await invoicePdf(inv));
});

// ---- unsubscribe ---------------------------------------------------------------------------
async function person(token) {
  const c = await Customer.findOne({ unsubToken: String(token) });
  if (!c) throw notFound('This link is not valid');
  return c;
}
const mask = (email = '') => email.replace(/^(.).*(@.*)$/, '$1•••$2');

router.get('/unsubscribe/:token', async (req, res) => {
  const c = await person(req.params.token);
  const org = await Organization.findById(c.orgId).lean();
  res.json({ company: org?.name, email: mask(c.email), unsubscribed: !!c.unsubscribedAt });
});
// POST only: mail scanners open links, and that must never unsubscribe anyone. Also serves one-click (RFC 8058).
router.post('/unsubscribe/:token', async (req, res) => {
  const c = await person(req.params.token);
  if (!c.unsubscribedAt) await Customer.updateOne({ _id: c._id }, { $set: { unsubscribedAt: new Date() } });
  if (c.email) await optOut(c.orgId, c.email);
  res.json({ unsubscribed: true });
});

module.exports = router;
