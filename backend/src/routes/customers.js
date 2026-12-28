'use strict';
const router = require('express').Router();
const Customer = require('../models/Customer');
const Invoice = require('../models/Invoice');
const Message = require('../models/Message');
const Organization = require('../models/Organization');
const Record = require('../models/Record');
const AuditLog = require('../models/AuditLog');
const { badRequest, conflict, notFound } = require('../lib/errors');
const { formatCents } = require('../lib/money');
const { DAY, longDate } = require('../lib/dates');
const { requireAdmin } = require('../middleware/auth');
const { mailLimiter } = require('../middleware/rateLimits');
const validate = require('../middleware/validate');
const s = require('../schemas');
const { billTo, invoiceOut } = require('../services/billing/invoices');
const { marketingBlock, optedOut, optOut } = require('../services/messaging/consent');
const { sendNow } = require('../services/messaging/send');
const { firstName, invoiceUrl } = require('../services/messaging/template');

const isAdmin = (u) => u.role === 'owner' || u.role === 'admin';
const rx = (q) => new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

function out(c) {
  const o = c.toObject ? c.toObject() : { ...c };
  delete o.unsubToken;
  return { ...o, id: o._id.toString(), marketingBlock: marketingBlock(o) };
}

/** What a technician needs to fill in a job, and nothing about money or marketing. */
const brief = (c) => ({ id: c._id.toString(), name: c.name, contactName: c.contactName, type: c.type, email: c.email, phone: c.phone, billing: c.billing, sites: c.sites });

async function find(req) {
  const c = await Customer.findOne({ _id: req.params.id, orgId: req.org._id });
  if (!c) throw notFound('Customer not found');
  return c;
}

// Search for the record form. Technicians must type something: they cannot browse the whole list.
router.get('/lookup', validate(s.listCustomers, 'query'), async (req, res) => {
  const { q } = req.validQuery;
  if (!q || q.length < 2) return res.json({ items: [] });
  const re = rx(q);
  const items = await Customer.find({ orgId: req.org._id, archived: false, $or: [{ name: re }, { contactName: re }, { phone: re }, { email: re }, { 'sites.street': re }, { 'billing.street': re }] })
    .sort({ name: 1 }).limit(8).lean();
  return res.json({ items: items.map(brief) });
});

router.use(requireAdmin);

router.get('/', validate(s.listCustomers, 'query'), async (req, res) => {
  const { q, status, type, tag, page, limit } = req.validQuery;
  const filter = { orgId: req.org._id, archived: status === 'archived' };
  if (status && status !== 'archived') filter.status = status;
  if (type) filter.type = type;
  if (tag) filter.tags = tag;
  if (q) {
    const re = rx(q);
    filter.$or = [{ name: re }, { contactName: re }, { email: re }, { phone: re }, { tags: re }, { 'sites.street': re }, { 'billing.street': re }, { 'billing.city': re }];
  }
  const [items, total, tags, unlinked] = await Promise.all([
    Customer.find(filter).collation({ locale: 'en', strength: 1 }).sort({ name: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Customer.countDocuments(filter),
    Customer.distinct('tags', { orgId: req.org._id, archived: false }),
    Record.countDocuments({ orgId: req.org._id, customerId: null, status: { $ne: 'void' }, 'customer.name': { $nin: [null, ''] } }),
  ]);
  const ids = items.map((c) => c._id);
  const [balances, services] = await Promise.all([
    Invoice.aggregate([{ $match: { orgId: req.org._id, customerId: { $in: ids }, status: 'open' } }, { $group: { _id: '$customerId', cents: { $sum: '$balanceCents' } } }]),
    Record.aggregate([{ $match: { orgId: req.org._id, customerId: { $in: ids }, status: 'completed' } }, { $group: { _id: '$customerId', last: { $max: '$service.date' }, count: { $sum: 1 } } }]),
  ]);
  const bal = new Map(balances.map((b) => [String(b._id), b.cents]));
  const svc = new Map(services.map((r) => [String(r._id), r]));
  res.json({
    items: items.map((c) => ({ ...out(c), balanceCents: bal.get(String(c._id)) || 0, lastService: svc.get(String(c._id))?.last || null, services: svc.get(String(c._id))?.count || 0 })),
    total, page, pages: Math.max(1, Math.ceil(total / limit)), tags: tags.sort(), unlinkedRecords: unlinked,
  });
});

/** Map a form body onto a customer, stamping consent changes with who and when. */
function apply(c, body, user) {
  const { consent, unsubscribed, resubscribe, allowDuplicate, ...rest } = body;
  const keys = ['type', 'status', 'name', 'contactName', 'email', 'phone', 'altPhone', 'billing', 'sites', 'tags', 'source', 'paymentTermsDays', 'notes'];
  for (const k of keys) c.set(k, rest[k]);
  const had = c.consent || {};
  const switched = consent && consent.status !== (had.status || 'none');
  if (switched || (consent?.at && +consent.at !== +(had.at || 0)) || (consent?.source && consent.source !== had.source)) {
    if (consent.at > Date.now() + DAY) throw badRequest('The consent date is in the future');
    c.consent = consent.status === 'none'
      ? { status: 'none' }
      : { status: consent.status, at: consent.at || (!switched && had.at) || new Date(), source: consent.source || (!switched && had.source) || `Recorded by ${user.name}` };
  }
  if (unsubscribed === true && !c.unsubscribedAt) c.unsubscribedAt = new Date();
  // Only a deliberate choice puts someone back on the list, never an old form being saved.
  if (resubscribe) c.unsubscribedAt = undefined;
}

/** Keep every record with this email address in step about unsubscribing. */
async function syncOptOut(c, resubscribe) {
  if (!c.email) return;
  const scope = { orgId: c.orgId, email: c.email, _id: { $ne: c._id } };
  if (resubscribe) await Customer.updateMany(scope, { $unset: { unsubscribedAt: 1 } });
  else if (c.unsubscribedAt) await optOut(c.orgId, c.email);
  else if (await optedOut(c.orgId, c.email)) c.unsubscribedAt = new Date();
}

async function assertUnique(req, exceptId) {
  if (!req.body.email || req.body.allowDuplicate) return;
  const twin = await Customer.findOne({ orgId: req.org._id, archived: false, email: req.body.email, ...(exceptId && { _id: { $ne: exceptId } }) }).lean();
  if (twin) throw conflict(`${twin.name} already uses this email`, { existingId: twin._id.toString(), existingName: twin.name });
}

router.post('/', validate(s.customer), async (req, res) => {
  await assertUnique(req);
  const c = new Customer({ orgId: req.org._id, createdBy: req.user._id });
  apply(c, req.body, req.user);
  await syncOptOut(c, req.body.resubscribe);
  await c.save();
  await AuditLog.record(req.user, 'customer.created', { entity: 'Customer', entityId: c._id, summary: c.name });
  res.status(201).json(out(c));
});

// ---- customers from past service records ------------------------------------
async function customerFromRecord(r, req) {
  const info = r.customer || {};
  const orgId = req.org._id;
  let c = info.email && (await Customer.findOne({ orgId, archived: false, email: info.email.toLowerCase() }));
  if (!c && info.name) {
    const same = { orgId, archived: false, name: new RegExp(`^${info.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') };
    // The same name alone is not enough: match it with a phone number or the same address.
    const or = [];
    if (info.phone) or.push({ phone: info.phone });
    if (r.site?.street) or.push({ 'sites.street': r.site.street });
    if (or.length) c = await Customer.findOne({ ...same, $or: or });
  }
  const site = r.site?.street ? { street: r.site.street, unit: r.site.unit, city: r.site.city, province: r.site.province, postal: r.site.postal } : null;
  let created = false;
  if (!c) {
    created = true;
    c = new Customer({
      orgId, createdBy: req.user._id, name: info.name, email: info.email, phone: info.phone, billing: site || {}, sites: site ? [site] : [],
      type: ['residential', 'multi_unit'].includes(r.serviceType) ? 'residential' : 'commercial', source: 'Service record',
    });
  } else if (site && !c.sites.some((x) => (x.street || '').toLowerCase() === site.street.toLowerCase() && (x.unit || '') === (site.unit || ''))) {
    c.sites.push(site);
  }
  if (r.status === 'completed' && r.service?.date && c.consent.status !== 'express' && (!c.consent.at || c.consent.at < r.service.date)) {
    c.consent = { status: 'implied', at: r.service.date, source: 'Completed service' };
  }
  await syncOptOut(c);
  await c.save();
  await Record.updateOne({ _id: r._id }, { $set: { customerId: c._id } });
  return { customer: c, created };
}

/** Matching records to customers happens one request at a time per company, or a double click makes duplicates. */
async function withLock(orgId, fn) {
  for (let i = 0; ; i++) {
    const free = { _id: orgId, $or: [{ customerLockAt: null }, { customerLockAt: { $lt: new Date(Date.now() - 2 * 60000) } }] };
    if ((await Organization.updateOne(free, { $set: { customerLockAt: new Date() } })).modifiedCount) break;
    if (i >= 50) throw conflict('Customers are being linked right now. Try again in a minute.');
    await new Promise((r) => setTimeout(r, 100));
  }
  try {
    return await fn();
  } finally {
    await Organization.updateOne({ _id: orgId }, { $unset: { customerLockAt: 1 } });
  }
}

router.post('/from-record/:id', async (req, res) => res.json(await withLock(req.org._id, async () => {
  const r = await Record.findOne({ _id: req.params.id, orgId: req.org._id }).lean();
  if (!r) throw notFound('Record not found');
  if (r.customerId) return { customerId: r.customerId };
  if (!r.customer?.name) throw badRequest('Add a customer name to this record first');
  const { customer } = await customerFromRecord(r, req);
  return { customerId: customer._id };
})));

router.post('/import-records', async (req, res) => res.json(await withLock(req.org._id, async () => {
  const cursor = Record.find({ orgId: req.org._id, customerId: null, status: { $ne: 'void' }, 'customer.name': { $nin: [null, ''] } }).sort({ createdAt: 1 }).limit(2000).lean().cursor();
  let created = 0;
  let linked = 0;
  for await (const r of cursor) {
    const result = await customerFromRecord(r, req);
    linked += 1;
    if (result.created) created += 1;
  }
  await AuditLog.record(req.user, 'customer.imported', { entity: 'Customer', summary: `${created} customers from ${linked} records` });
  return { created, linked };
})));

// ---- one customer -------------------------------------------------------------
router.get('/:id', async (req, res) => {
  const c = await find(req);
  const scope = { orgId: req.org._id, customerId: c._id };
  const [records, invoices, messages, totals] = await Promise.all([
    Record.find(scope).sort({ 'service.date': -1 }).limit(100).select('jobNumber status service.date service.targetPests service.visitType site followUp applicator.name').lean(),
    Invoice.find(scope).sort({ issueDate: -1, createdAt: -1 }).limit(100).select('-items -payments').lean(),
    Message.find(scope).sort({ createdAt: -1 }).limit(100).lean(),
    Invoice.aggregate([
      { $match: { ...scope, status: { $in: ['open', 'paid'] } } },
      { $group: { _id: null, invoiced: { $sum: '$totalCents' }, paid: { $sum: '$paidCents' }, balance: { $sum: '$balanceCents' } } },
    ]),
  ]);
  res.json({
    ...out(c),
    records: records.map((r) => ({ ...r, id: r._id.toString() })),
    invoices: invoices.map((i) => invoiceOut(i, req.org)),
    messages: messages.map((m) => ({ ...m, id: m._id.toString() })),
    totals: { invoiced: totals[0]?.invoiced || 0, paid: totals[0]?.paid || 0, balance: totals[0]?.balance || 0 },
  });
});

router.put('/:id', validate(s.customer), async (req, res) => {
  const c = await find(req);
  if (req.body.email !== c.email) await assertUnique(req, c._id);
  apply(c, req.body, req.user);
  await syncOptOut(c, req.body.resubscribe);
  await c.save();
  // Drafts follow the customer. Issued invoices keep the details they were issued with.
  await Invoice.updateMany({ orgId: req.org._id, customerId: c._id, status: 'draft' }, { $set: { billTo: billTo(c) } });
  await AuditLog.record(req.user, 'customer.updated', { entity: 'Customer', entityId: c._id, summary: c.name });
  res.json(out(c));
});

// Archived, never deleted: invoices and service records must stay traceable.
router.post('/:id/archive', async (req, res) => {
  const c = await find(req);
  if (await Invoice.exists({ orgId: req.org._id, customerId: c._id, status: 'open' })) throw badRequest('This customer still has unpaid invoices. Settle or void them first.');
  c.archived = true;
  await c.save();
  await AuditLog.record(req.user, 'customer.archived', { entity: 'Customer', entityId: c._id, summary: c.name });
  res.json(out(c));
});
router.post('/:id/restore', async (req, res) => {
  const c = await find(req);
  c.archived = false;
  await c.save();
  res.json(out(c));
});

router.post('/:id/statement', mailLimiter, async (req, res) => {
  const c = await find(req);
  if (!c.email) throw badRequest('This customer has no email address');
  const open = await Invoice.find({ orgId: req.org._id, customerId: c._id, status: 'open' }).sort({ dueDate: 1 });
  if (!open.length) throw badRequest('Nothing is owing, so there is no statement to send');
  const total = open.reduce((n, i) => n + i.balanceCents, 0);
  const MAX = 30;
  const more = open.length > MAX ? `\n\nand ${open.length - MAX} more` : '';
  const lines = open.slice(0, MAX).map((i) => `${i.number}: ${formatCents(i.balanceCents)}, due ${longDate(i.dueDate)}\n${invoiceUrl(i)}`).join('\n\n');
  const message = await sendNow({
    org: req.org, user: req.user, kind: 'statement', customerId: c._id, to: c.email,
    subject: `Account statement from ${req.org.name}`,
    body: `Hi ${firstName(c)},\n\nYour account balance is ${formatCents(total)}. These invoices are open:\n\n${lines}${more}\n\nQuestions? Just reply to this email.`,
  });
  res.json({ message });
});

module.exports = router;
