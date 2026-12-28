'use strict';
const router = require('express').Router();
const Customer = require('../models/Customer');
const Invoice = require('../models/Invoice');
const Message = require('../models/Message');
const Record = require('../models/Record');
const AuditLog = require('../models/AuditLog');
const { z } = require('zod');
const mailer = require('../lib/mailer');
const { badRequest, forbidden, notFound } = require('../lib/errors');
const { formatCents } = require('../lib/money');
const { today, addDays, longDate } = require('../lib/dates');
const { defaultTaxes } = require('../config/taxes');
const { requireAdmin } = require('../middleware/auth');
const { mailLimiter } = require('../middleware/rateLimits');
const validate = require('../middleware/validate');
const s = require('../schemas');
const { formatAddress, billTo, recalc, invoiceOut, completeDraft, issue, applyPaymentState, invoiceEmail } = require('../services/billing/invoices');
const { invoicePdf } = require('../services/billing/pdf');
const { renewImplied } = require('../services/messaging/consent');
const { assertCanSend, sendNow } = require('../services/messaging/send');
const { firstName, invoiceUrl } = require('../services/messaging/template');

router.use(requireAdmin);

async function find(req) {
  const inv = await Invoice.findOne({ _id: req.params.id, orgId: req.org._id });
  if (!inv) throw notFound('Invoice not found');
  return inv;
}
async function customerOf(req, id) {
  const c = await Customer.findOne({ _id: id, orgId: req.org._id });
  if (!c) throw badRequest('Choose a customer');
  return c;
}
const audit = (req, action, inv, summary) => AuditLog.record(req.user, `invoice.${action}`, { entity: 'Invoice', entityId: inv._id, summary: summary || inv.number || 'Draft invoice' });

async function full(inv, req) {
  if (inv.status === 'draft') completeDraft(inv, req.org);
  const [history, messages, customer] = await Promise.all([
    AuditLog.find({ orgId: req.org._id, entity: 'Invoice', entityId: inv._id }).sort({ createdAt: -1 }).limit(50).select('action actorName summary createdAt').lean(),
    Message.find({ orgId: req.org._id, invoiceId: inv._id }).sort({ createdAt: -1 }).limit(20).select('to subject status error kind createdAt sentAt').lean(),
    Customer.findById(inv.customerId).lean(),
  ]);
  return { ...invoiceOut(inv, req.org), url: invoiceUrl(inv), history, messages, email: invoiceEmail(inv, req.org, customer || {}), emailLive: mailer.live };
}

// ---- list -----------------------------------------------------------------------
router.get('/', validate(s.listInvoices, 'query'), async (req, res) => {
  const { q, status, customer, page, limit } = req.validQuery;
  const now = today(req.org);
  const filter = { orgId: req.org._id };
  if (status === 'overdue') Object.assign(filter, { status: 'open', dueDate: { $lt: now } });
  else if (status) filter.status = status;
  if (customer) filter.customerId = customer;
  if (q) {
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ number: re }, { 'billTo.name': re }, { 'billTo.email': re }, { serviceAddress: re }];
  }
  const [items, total, [sum]] = await Promise.all([
    Invoice.find(filter).sort({ issueDate: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).select('-items -payments').lean(),
    Invoice.countDocuments(filter),
    Invoice.aggregate([
      { $match: { orgId: req.org._id, status: { $in: ['draft', 'open'] } } },
      {
        $group: {
          _id: null,
          drafts: { $sum: { $cond: [{ $eq: ['$status', 'draft'] }, 1, 0] } },
          outstanding: { $sum: { $cond: [{ $eq: ['$status', 'open'] }, '$balanceCents', 0] } },
          overdue: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'open'] }, { $lt: ['$dueDate', now] }] }, '$balanceCents', 0] } },
          overdueCount: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'open'] }, { $lt: ['$dueDate', now] }] }, 1, 0] } },
        },
      },
    ]),
  ]);
  res.json({
    items: items.map((i) => invoiceOut(i, req.org)), total, page, pages: Math.max(1, Math.ceil(total / limit)),
    summary: sum || { drafts: 0, outstanding: 0, overdue: 0, overdueCount: 0 },
  });
});

// ---- starting point for a new invoice, optionally from a customer or a job -------------
router.get('/new', validate(z.object({ customer: s.recordBody.shape.customerId, record: s.recordBody.shape.customerId }), 'query'), async (req, res) => {
  let customerId = req.validQuery.customer;
  const record = req.validQuery.record && (await Record.findOne({ _id: req.validQuery.record, orgId: req.org._id }).lean());
  if (record && !customerId) customerId = record.customerId; // a customer chosen by hand wins
  const customer = customerId ? await Customer.findOne({ _id: customerId, orgId: req.org._id }).lean() : null;
  const site = record?.site?.street ? record.site : customer?.sites?.[0] || customer?.billing;
  const province = site?.province || req.org.province;
  const terms = customer?.paymentTermsDays ?? req.org.billing.termsDays ?? 14;
  const issueDate = today(req.org);
  const existing = record ? await Invoice.findOne({ orgId: req.org._id, recordId: record._id, status: { $ne: 'void' } }).select('number status').lean() : null;
  const visit = record && [(record.service?.targetPests || []).join(', '), record.service?.date && `service on ${longDate(record.service.date)}`, record.jobNumber].filter(Boolean).join(', ');
  res.json({
    customer: customer && { id: customer._id, name: customer.name, email: customer.email, sites: customer.sites, billing: customer.billing },
    recordId: record?._id, existing: existing && { id: existing._id, number: existing.number },
    issueDate, dueDate: addDays(issueDate, terms), termsDays: terms, province, serviceAddress: formatAddress(site || {}),
    taxes: defaultTaxes(req.org, province),
    items: [{ description: record ? `Pest control service: ${visit}` : '', quantity: 1, unitCents: 0, taxable: true }],
    discount: { type: 'none', value: 0 },
    notes: req.org.billing.footerNote || '', paymentInstructions: req.org.billing.paymentInstructions || '',
  });
});

async function fill(inv, req) {
  const customer = await customerOf(req, req.body.customerId);
  if (req.body.recordId && !(await Record.exists({ _id: req.body.recordId, orgId: req.org._id }))) throw badRequest('That service record does not exist');
  // Named one by one: a field left out of the form must clear, not keep its old value.
  const { recordId, serviceAddress, province, notes, paymentInstructions } = req.body;
  inv.set({ ...req.body, recordId, serviceAddress, province, notes, paymentInstructions, billTo: billTo(customer) });
  inv.from = { name: req.org.name, address: req.org.address, phone: req.org.phone, email: req.org.email };
  recalc(inv);
}

router.post('/', validate(s.invoice), async (req, res) => {
  const inv = new Invoice({ orgId: req.org._id, createdBy: req.user._id });
  await fill(inv, req);
  await inv.save();
  await audit(req, 'created', inv);
  res.status(201).json(await full(inv, req));
});

router.get('/:id', async (req, res) => res.json(await full(await find(req), req)));

router.put('/:id', validate(s.invoice), async (req, res) => {
  const inv = await find(req);
  if (inv.status !== 'draft') throw forbidden('This invoice was already issued. Void it and make a copy to correct it.');
  await fill(inv, req);
  await inv.save();
  res.json(await full(inv, req));
});

router.delete('/:id', async (req, res) => {
  const inv = await find(req);
  const gone = await Invoice.deleteOne({ _id: inv._id, status: 'draft' });
  if (!gone.deletedCount) throw forbidden('Issued invoices are kept for your tax records. Void it instead.');
  await audit(req, 'deleted', inv);
  res.status(204).end();
});

router.get('/:id/pdf', async (req, res) => {
  const inv = await find(req);
  if (inv.status === 'draft') completeDraft(inv, req.org);
  res.type('application/pdf').set('Content-Disposition', `inline; filename="${inv.number || 'draft'}.pdf"`).send(await invoicePdf(inv));
});

// ---- issue and send ----------------------------------------------------------------
router.post('/:id/issue', async (req, res) => {
  const inv = await find(req);
  if (inv.status !== 'draft') throw badRequest('This invoice was already issued');
  await issue(inv, req.org);
  await audit(req, 'issued', inv);
  res.json(await full(inv, req));
});

router.post('/:id/send', mailLimiter, validate(s.sendInvoice), async (req, res) => {
  assertCanSend(req.org, 'invoice');
  const inv = await find(req);
  if (inv.status === 'void') throw badRequest('This invoice is void');
  const to = req.body.to || inv.billTo.email;
  if (!to) throw badRequest('Enter an email address to send to');

  const wasDraft = inv.status === 'draft';
  await issue(inv, req.org);
  // A draft has no number yet when the subject is written, so it is added here.
  const subject = wasDraft && !req.body.subject.includes(inv.number) ? req.body.subject.replace(/^Invoice from /, `Invoice ${inv.number} from `) : req.body.subject;
  const message = await sendNow({
    org: req.org, user: req.user, kind: 'invoice', customerId: inv.customerId, invoiceId: inv._id, to, subject,
    body: `${req.body.message}\n\n${invoiceUrl(inv)}`,
  });
  const delivered = message.status === 'sent' || message.status === 'simulated';
  await audit(req, delivered ? 'sent' : message.status === 'queued' ? 'send_queued' : 'send_failed', inv, `${inv.number} to ${to}${message.status === 'simulated' ? ' (simulated)' : ''}`);
  res.json({ ...(await full(await find(req), req)), delivery: { status: message.status, error: message.error, to } });
});

router.post('/:id/void', validate(s.voidRecord), async (req, res) => {
  const inv = await find(req);
  if (inv.status === 'draft') throw badRequest('Delete the draft instead');
  if (inv.status === 'void') throw badRequest('Already void');
  if (inv.payments.length) throw badRequest('Remove the recorded payments first, so your books stay right');
  inv.status = 'void';
  inv.voided = { at: new Date(), byName: req.user.name, reason: req.body.reason };
  await inv.save();
  await audit(req, 'voided', inv, `${inv.number}: ${req.body.reason}`);
  res.json(await full(inv, req));
});

router.post('/:id/duplicate', async (req, res) => {
  const src = await find(req);
  const customer = await customerOf(req, src.customerId);
  const issueDate = today(req.org);
  const terms = customer.paymentTermsDays ?? req.org.billing.termsDays ?? 14;
  const o = src.toObject();
  const copy = new Invoice({
    orgId: req.org._id, createdBy: req.user._id, customerId: src.customerId, recordId: src.status === 'void' ? src.recordId : undefined,
    items: o.items, discount: o.discount, taxes: o.taxes, notes: o.notes, paymentInstructions: o.paymentInstructions,
    serviceAddress: o.serviceAddress, province: o.province, billTo: billTo(customer), from: o.from, issueDate, dueDate: addDays(issueDate, terms),
  });
  recalc(copy);
  await copy.save();
  await audit(req, 'created', copy, `Copied from ${src.number || 'a draft'}`);
  res.status(201).json(await full(copy, req));
});

// ---- payments -------------------------------------------------------------------------
router.post('/:id/payments', validate(s.payment), async (req, res) => {
  const inv = await find(req);
  const { sendReceipt, ...p } = req.body;
  if (inv.status !== 'open') throw badRequest(inv.status === 'draft' ? 'Send or issue the invoice first' : `This invoice is ${inv.status}`);
  if (p.amountCents > inv.balanceCents) throw badRequest(`That is more than the ${formatCents(inv.balanceCents)} owing`);
  if (p.date > today(req.org)) throw badRequest('The payment date is in the future');
  inv.payments.push({ ...p, by: req.user._id, byName: req.user.name });
  applyPaymentState(inv);
  await inv.save();
  await renewImplied(req.org._id, inv.customerId, p.date, 'Payment received');
  await audit(req, 'payment', inv, `${formatCents(p.amountCents)} received`);

  let receipt = null;
  const customer = await Customer.findById(inv.customerId).lean();
  if (sendReceipt && inv.billTo.email && mailer.usable) {
    const left = inv.balanceCents > 0 ? `The remaining balance is ${formatCents(inv.balanceCents)}, due ${longDate(inv.dueDate)}.` : 'This invoice is now paid in full.';
    const m = await sendNow({
      org: req.org, user: req.user, kind: 'receipt', customerId: inv.customerId, invoiceId: inv._id, to: inv.billTo.email,
      subject: `Payment received for invoice ${inv.number}`,
      body: `Hi ${firstName(customer || {})},\n\nWe received your payment of ${formatCents(p.amountCents)} on ${longDate(p.date)} for invoice ${inv.number}. ${left}\n\n${invoiceUrl(inv)}\n\nThank you.`,
    });
    receipt = m.status;
  }
  res.status(201).json({ ...(await full(inv, req)), receipt });
});

router.delete('/:id/payments/:paymentId', async (req, res) => {
  const inv = await find(req);
  const p = inv.payments.id(req.params.paymentId);
  if (!p) throw notFound('Payment not found');
  const amount = p.amountCents;
  inv.payments.pull(p._id);
  applyPaymentState(inv);
  await inv.save();
  await audit(req, 'payment_removed', inv, `${formatCents(amount)} removed`);
  res.json(await full(inv, req));
});

module.exports = router;
