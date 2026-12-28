'use strict';
const router = require('express').Router();
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const Session = require('../models/Session');
const AuditLog = require('../models/AuditLog');
const { getPlan } = require('../config/plans');
const { badRequest, conflict, forbidden, notFound } = require('../lib/errors');
const { requireAdmin } = require('../middleware/auth');
const validate = require('../middleware/validate');
const s = require('../schemas');
const { BCRYPT_ROUNDS } = require('./auth');

router.use(requireAdmin);

router.get('/', async (req, res) => {
  const users = await User.find({ orgId: req.org._id }).sort({ createdAt: 1 });
  const plan = getPlan(req.org.plan);
  res.json({
    items: users.map((u) => u.toPublic()),
    seats: { used: users.filter((u) => u.active).length, limit: plan.seats },
  });
});

// Owners/admins create technician accounts with a one-time temporary password
// that must be changed at first sign-in.
router.post('/', validate(s.createMember), async (req, res) => {
  const plan = getPlan(req.org.plan);
  const active = await User.countDocuments({ orgId: req.org._id, active: true });
  if (active >= plan.seats) throw forbidden(`Your ${plan.name} plan includes ${plan.seats} seat(s). Upgrade to add more people.`);
  if (await User.exists({ email: req.body.email })) throw conflict('An account with this email already exists');

  const tempPassword = `${crypto.randomBytes(9).toString('base64url')}!7`;
  const user = await User.create({
    ...req.body,
    orgId: req.org._id,
    passwordHash: await bcrypt.hash(tempPassword, BCRYPT_ROUNDS),
    mustChangePassword: true,
  });
  await AuditLog.record(req.user, 'team.added', { entity: 'User', entityId: user._id, summary: `${user.name} (${user.role})` });
  res.status(201).json({ user: user.toPublic(), tempPassword });
});

router.patch('/:id', validate(s.updateMember), async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, orgId: req.org._id });
  if (!user) throw notFound('Team member not found');
  if (user.role === 'owner') throw forbidden('The account owner cannot be changed here');
  if (user._id.equals(req.user._id) && req.body.active === false) throw badRequest('You cannot deactivate yourself');
  if (req.user.role === 'admin' && user.role === 'admin' && !user._id.equals(req.user._id)) {
    throw forbidden('Only the owner can change another administrator');
  }

  if (req.body.active === true && !user.active) {
    const plan = getPlan(req.org.plan);
    const active = await User.countDocuments({ orgId: req.org._id, active: true });
    if (active >= plan.seats) throw forbidden(`All ${plan.seats} seats are in use`);
  }

  const deactivating = req.body.active === false && user.active;
  Object.assign(user, req.body);
  if (deactivating) user.tokenVersion = (user.tokenVersion || 0) + 1; // immediate lock-out
  await user.save();
  if (deactivating) await Session.deleteMany({ userId: user._id });

  await AuditLog.record(req.user, deactivating ? 'team.deactivated' : 'team.updated', {
    entity: 'User',
    entityId: user._id,
    summary: user.name,
    meta: req.body,
  });
  res.json({ user: user.toPublic() });
});

router.post('/:id/reset-password', async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, orgId: req.org._id });
  if (!user) throw notFound('Team member not found');
  if (user.role === 'owner' && !user._id.equals(req.user._id)) throw forbidden();
  const tempPassword = `${crypto.randomBytes(9).toString('base64url')}!7`;
  user.passwordHash = await bcrypt.hash(tempPassword, BCRYPT_ROUNDS);
  user.mustChangePassword = true;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  await Session.deleteMany({ userId: user._id });
  await AuditLog.record(req.user, 'team.password_reset', { entity: 'User', entityId: user._id, summary: user.name });
  res.json({ tempPassword });
});

module.exports = router;
