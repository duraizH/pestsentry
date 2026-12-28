'use strict';
const router = require('express').Router();
const Customer = require('../models/Customer');
const Expense = require('../models/Expense');
const Invoice = require('../models/Invoice');
const AuditLog = require('../models/AuditLog');
const { toCsv } = require('../lib/csv');
const { notFound, badRequest } = require('../lib/errors');
const { today, addDays, daysBetween } = require('../lib/dates');
const { requireAdmin } = require('../middleware/auth');
const validate = require('../middleware/validate');
const s = require('../schemas');
const { displayStatus } = require('../services/billing/invoices');

router.use(requireAdmin);
const ISSUED = { $in: ['open', 'paid'] };

// ---- overview ---------------------------------------------------------------------
// Sales tax follows the invoice date (accrual), as CRA expects by default. The
// income and expense figures follow the money (cash basis). The page says so.
router.get('/summary', validate(s.dateRange, 'query'), async (req, res) => {
  const { from, to } = req.validQuery;
  const orgId = req.org._id;
  const now = today(req.org);
  const range = { $gte: from, $lt: addDays(to, 1) };
  const month = (field) => ({ $dateToString: { format: '%Y-%m', date: field, timezone: 'UTC' } });

  const [invoiced, taxes, paid, spent, open, top] = await Promise.all([
    Invoice.aggregate([{ $match: { orgId, status: ISSUED, issueDate: range } }, { $group: { _id: null, cents: { $sum: '$totalCents' }, net: { $sum: { $subtract: ['$totalCents', '$taxCents'] } }, count: { $sum: 1 } } }]),
    Invoice.aggregate([{ $match: { orgId, status: ISSUED, issueDate: range } }, { $unwind: '$taxLines' }, { $group: { _id: '$taxLines.name', cents: { $sum: '$taxLines.cents' } } }, { $sort: { _id: 1 } }]),
    Invoice.aggregate([{ $match: { orgId, 'payments.date': range } }, { $unwind: '$payments' }, { $match: { 'payments.date': range } }, { $group: { _id: month('$payments.date'), cents: { $sum: '$payments.amountCents' } } }]),
    Expense.aggregate([{ $match: { orgId, date: range } }, { $group: { _id: { month: month('$date'), category: '$category' }, cents: { $sum: '$amountCents' }, tax: { $sum: '$taxCents' } } }]),
    Invoice.find({ orgId, status: 'open' }).select('dueDate balanceCents customerId billTo.name').lean(),
    Invoice.aggregate([
      { $match: { orgId, 'payments.date': range } }, { $unwind: '$payments' }, { $match: { 'payments.date': range } },
      { $group: { _id: '$customerId', cents: { $sum: '$payments.amountCents' } } }, { $sort: { cents: -1 } }, { $limit: 5 },
      { $lookup: { from: 'customers', localField: '_id', foreignField: '_id', as: 'c' } },
    ]),
  ]);

  const byMonth = new Map();
  for (let d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1)); d <= to; d.setUTCMonth(d.getUTCMonth() + 1)) {
    byMonth.set(d.toISOString().slice(0, 7), { month: d.toISOString().slice(0, 7), collected: 0, expenses: 0 });
  }
  paid.forEach((p) => (byMonth.get(p._id).collected = p.cents));
  const categories = {};
  let expenses = 0;
  let taxPaid = 0;
  spent.forEach((e) => {
    byMonth.get(e._id.month).expenses += e.cents;
    categories[e._id.category] = (categories[e._id.category] || 0) + e.cents;
    expenses += e.cents;
    taxPaid += e.tax;
  });

  const aging = { current: 0, d30: 0, d60: 0, d90: 0, older: 0 };
  for (const i of open) {
    const late = daysBetween(i.dueDate, now);
    aging[late <= 0 ? 'current' : late <= 30 ? 'd30' : late <= 60 ? 'd60' : late <= 90 ? 'd90' : 'older'] += i.balanceCents;
  }
  const collected = paid.reduce((n, p) => n + p.cents, 0);
  const outstanding = open.reduce((n, i) => n + i.balanceCents, 0);
  res.json({
    invoiced: invoiced[0]?.cents || 0, invoicedNet: invoiced[0]?.net || 0, invoiceCount: invoiced[0]?.count || 0,
    collected, expenses, net: collected - expenses,
    outstanding, overdue: outstanding - aging.current, aging,
    monthly: [...byMonth.values()],
    categories: Object.entries(categories).map(([category, cents]) => ({ category, cents })).sort((a, b) => b.cents - a.cents),
    tax: { collected: taxes.map((t) => ({ name: t._id, cents: t.cents })), paid: taxPaid },
    topCustomers: top.map((t) => ({ id: t._id, name: t.c[0]?.name || 'Unknown', cents: t.cents })),
  });
});

// ---- expenses -----------------------------------------------------------------------
const out = (e) => ({ ...(e.toObject ? e.toObject() : e), id: e._id.toString() });

router.get('/expenses', validate(s.dateRange, 'query'), async (req, res) => {
  const { from, to } = req.validQuery;
  const items = await Expense.find({ orgId: req.org._id, date: { $gte: from, $lt: addDays(to, 1) } }).sort({ date: -1, _id: -1 }).limit(500).lean();
  const total = items.length < 500 ? items.length : await Expense.countDocuments({ orgId: req.org._id, date: { $gte: from, $lt: addDays(to, 1) } });
  res.json({ items: items.map(out), total });
});
router.post('/expenses', validate(s.expense), async (req, res) => {
  const e = await Expense.create({ ...req.body, orgId: req.org._id, createdBy: req.user._id });
  await AuditLog.record(req.user, 'expense.created', { entity: 'Expense', entityId: e._id, summary: e.vendor });
  res.status(201).json(out(e));
});
router.put('/expenses/:id', validate(s.expense), async (req, res) => {
  const e = await Expense.findOne({ _id: req.params.id, orgId: req.org._id });
  if (!e) throw notFound('Expense not found');
  for (const k of ['date', 'vendor', 'category', 'amountCents', 'taxCents', 'reference', 'notes']) e.set(k, req.body[k]);
  await e.save();
  await AuditLog.record(req.user, 'expense.updated', { entity: 'Expense', entityId: e._id, summary: e.vendor });
  res.json(out(e));
});
router.delete('/expenses/:id', async (req, res) => {
  const e = await Expense.findOneAndDelete({ _id: req.params.id, orgId: req.org._id });
  if (!e) throw notFound('Expense not found');
  await AuditLog.record(req.user, 'expense.deleted', { entity: 'Expense', entityId: e._id, summary: `${e.vendor}, ${(e.amountCents / 100).toFixed(2)}` });
  res.status(204).end();
});

// ---- CSV for the bookkeeper --------------------------------------------------------------
const money = (c) => (c || 0) / 100;
const EXPORTS = {
  async invoices(org, range) {
    const rows = await Invoice.find({ orgId: org._id, status: { $ne: 'draft' }, issueDate: range }).sort({ issueDate: 1, number: 1 }).lean();
    return [
      ['Number', 'Issued', 'Due', 'Customer', 'Status', 'Subtotal', 'Discount', 'Taxes', 'Tax', 'Total', 'Paid', 'Balance'],
      // A void invoice stays in the list, at zero, so the columns add up to the summary.
      rows.map((i) => (i.status === 'void' ? { ...i, subtotalCents: 0, discountCents: 0, taxLines: [], taxCents: 0, totalCents: 0, balanceCents: 0 } : i)).map((i) => [i.number, i.issueDate, i.dueDate, i.billTo.name, displayStatus(i, org), money(i.subtotalCents), money(i.discountCents), i.taxLines.map((t) => `${t.name} ${t.rate}% ${money(t.cents).toFixed(2)}`).join('; '), money(i.taxCents), money(i.totalCents), money(i.paidCents), money(i.balanceCents)]),
    ];
  },
  async payments(org, range) {
    const rows = await Invoice.aggregate([{ $match: { orgId: org._id, 'payments.date': range } }, { $unwind: '$payments' }, { $match: { 'payments.date': range } }, { $sort: { 'payments.date': 1 } }]);
    return [['Date', 'Invoice', 'Customer', 'Method', 'Reference', 'Amount'], rows.map((r) => [r.payments.date, r.number, r.billTo.name, r.payments.method, r.payments.reference, money(r.payments.amountCents)])];
  },
  async expenses(org, range) {
    const rows = await Expense.find({ orgId: org._id, date: range }).sort({ date: 1 }).lean();
    return [['Date', 'Vendor', 'Category', 'Total', 'Tax included', 'Reference', 'Notes'], rows.map((e) => [e.date, e.vendor, e.category, money(e.amountCents), money(e.taxCents), e.reference, e.notes])];
  },
  async customers(org) {
    const rows = await Customer.find({ orgId: org._id, archived: false }).sort({ name: 1 }).lean();
    return [['Name', 'Contact', 'Type', 'Status', 'Email', 'Phone', 'Street', 'Unit', 'City', 'Province', 'Postal', 'Tags', 'Email consent', 'Unsubscribed'], rows.map((c) => [c.name, c.contactName, c.type, c.status, c.email, c.phone, c.billing?.street, c.billing?.unit, c.billing?.city, c.billing?.province, c.billing?.postal, c.tags.join('; '), c.consent?.status, c.unsubscribedAt])];
  },
};

router.get('/export/:type', validate(s.dateRange, 'query'), async (req, res) => {
  const make = Object.hasOwn(EXPORTS, req.params.type) && EXPORTS[req.params.type];
  if (!make) throw badRequest('Unknown export');
  const { from, to } = req.validQuery;
  const [headers, rows] = await make(req.org, { $gte: from, $lt: addDays(to, 1) });
  await AuditLog.record(req.user, 'finance.exported', { summary: req.params.type });
  res.type('text/csv; charset=utf-8').attachment(`${req.params.type}.csv`).send(toCsv(headers, rows));
});

module.exports = router;
