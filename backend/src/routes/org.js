'use strict';
const router = require('express').Router();
const AuditLog = require('../models/AuditLog');
const { PROVINCES } = require('../config/provinces');
const { PROVINCE_TAXES, taxesAfterMove } = require('../config/taxes');
const { PLANS } = require('../config/plans');
const { requireAdmin } = require('../middleware/auth');
const validate = require('../middleware/validate');
const s = require('../schemas');
const { orgPublic } = require('./auth');

router.get('/', (req, res) => res.json({ org: orgPublic(req.org) }));

router.patch('/', requireAdmin, validate(s.updateOrg), async (req, res) => {
  const { settings, ...rest } = req.body;
  const moved = rest.province && rest.province !== req.org.province;
  Object.assign(req.org, rest);
  // The old province's rates would be wrong on every new invoice.
  if (moved && req.org.billing?.taxes?.length) req.org.billing.taxes = taxesAfterMove(req.org.toObject());
  if (settings) Object.assign(req.org.settings, settings);
  await req.org.save();
  await AuditLog.record(req.user, 'org.updated', { entity: 'Organization', entityId: req.org._id, meta: req.body });
  res.json({ org: orgPublic(req.org) });
});

router.patch('/billing', requireAdmin, validate(s.billingSettings), async (req, res) => {
  req.org.billing = req.body;
  await req.org.save();
  await AuditLog.record(req.user, 'org.billing_updated', { entity: 'Organization', entityId: req.org._id });
  res.json({ org: orgPublic(req.org) });
});

router.get('/audit', requireAdmin, async (req, res) => {
  const items = await AuditLog.find({ orgId: req.org._id }).sort({ createdAt: -1 }).limit(100).lean();
  res.json({ items });
});

// Reference data for forms: provinces with their rule status, and plans.
router.get('/reference', (_req, res) => {
  res.json({
    provinces: Object.entries(PROVINCES).map(([code, p]) => ({
      code,
      name: p.name,
      taxes: PROVINCE_TAXES[code],
      retentionYears: p.retentionYears,
      verified: p.verified,
      authority: p.authority,
    })),
    plans: Object.values(PLANS),
  });
});

module.exports = router;
