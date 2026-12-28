'use strict';
const router = require('express').Router();
const Customer = require('../models/Customer');
const Message = require('../models/Message');
const mailer = require('../lib/mailer');
const { badRequest, notFound } = require('../lib/errors');
const { requireAdmin } = require('../middleware/auth');
const { mailLimiter } = require('../middleware/rateLimits');
const validate = require('../middleware/validate');
const s = require('../schemas');
const { sendNow, deliverNow } = require('../services/messaging/send');

router.use(requireAdmin);
const out = (m) => ({ ...(m.toObject ? m.toObject() : m), id: m._id.toString() });

async function customerOf(req) {
  const c = await Customer.findOne({ _id: req.body.customerId, orgId: req.org._id });
  if (!c) throw notFound('Customer not found');
  return c;
}

router.get('/', validate(s.listMessages, 'query'), async (req, res) => {
  const { q, channel, status, customer, page, limit } = req.validQuery;
  const filter = { orgId: req.org._id };
  if (channel) filter.channel = channel;
  if (status) filter.status = status;
  if (customer) filter.customerId = customer;
  if (q) {
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const people = await Customer.find({ orgId: req.org._id, name: re }).select('_id').limit(200).lean();
    filter.$or = [{ subject: re }, { body: re }, { to: re }, { customerId: { $in: people.map((p) => p._id) } }];
  }
  const [items, total, failed] = await Promise.all([
    Message.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('customerId', 'name').populate('invoiceId', 'number').lean(),
    Message.countDocuments(filter),
    Message.countDocuments({ orgId: req.org._id, status: 'failed' }),
  ]);
  res.json({
    items: items.map(({ customerId, invoiceId, ...m }) => ({
      ...m, id: m._id.toString(),
      customer: customerId && { id: customerId._id, name: customerId.name },
      invoice: invoiceId && { id: invoiceId._id, number: invoiceId.number },
    })),
    total, page, pages: Math.max(1, Math.ceil(total / limit)), failed, emailLive: mailer.live,
  });
});

router.post('/send', mailLimiter, validate(s.sendMessage), async (req, res) => {
  const c = await customerOf(req);
  if (!c.email) throw badRequest('This customer has no email address');
  const m = await sendNow({ org: req.org, user: req.user, kind: 'manual', customerId: c._id, to: c.email, subject: req.body.subject, body: req.body.body });
  res.status(201).json(out(m));
});

router.post('/log', validate(s.logMessage), async (req, res) => {
  const c = await customerOf(req);
  const m = await Message.create({ ...req.body, customerId: c._id, orgId: req.org._id, status: 'logged', by: req.user._id, byName: req.user.name });
  res.status(201).json(out(m));
});

router.post('/:id/retry', mailLimiter, async (req, res) => {
  const m = await Message.findOneAndUpdate(
    { _id: req.params.id, orgId: req.org._id, status: 'failed' },
    { $set: { status: 'queued', attempts: 0, nextAttemptAt: new Date() }, $unset: { error: 1 } },
  );
  if (!m) throw badRequest('Only failed messages can be retried');
  res.json(out((await deliverNow(m._id)) || (await Message.findById(m._id))));
});

module.exports = router;
