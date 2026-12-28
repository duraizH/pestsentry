'use strict';
const router = require('express').Router();
const Product = require('../models/Product');
const AuditLog = require('../models/AuditLog');
const { notFound } = require('../lib/errors');
const { requireAdmin } = require('../middleware/auth');
const validate = require('../middleware/validate');
const s = require('../schemas');

const out = (p) => ({ ...p, id: p._id.toString() });

router.get('/', async (req, res) => {
  const filter = { orgId: req.org._id };
  if (req.query.all !== '1') filter.archived = false;
  const items = await Product.find(filter).sort({ name: 1 }).limit(500).lean();
  res.json({ items: items.map(out) });
});

router.post('/', requireAdmin, validate(s.product), async (req, res) => {
  const p = await Product.create({ ...req.body, orgId: req.org._id });
  await AuditLog.record(req.user, 'product.created', { entity: 'Product', entityId: p._id, summary: p.name });
  res.status(201).json(out(p.toObject()));
});

router.put('/:id', requireAdmin, validate(s.product), async (req, res) => {
  const p = await Product.findOneAndUpdate({ _id: req.params.id, orgId: req.org._id }, req.body, { new: true, runValidators: true }).lean();
  if (!p) throw notFound('Product not found');
  await AuditLog.record(req.user, 'product.updated', { entity: 'Product', entityId: p._id, summary: p.name });
  res.json(out(p));
});

// Products are archived rather than deleted: past records keep their own copy.
router.delete('/:id', requireAdmin, async (req, res) => {
  const p = await Product.findOneAndUpdate({ _id: req.params.id, orgId: req.org._id }, { archived: true }, { new: true }).lean();
  if (!p) throw notFound('Product not found');
  res.json(out(p));
});

module.exports = router;
