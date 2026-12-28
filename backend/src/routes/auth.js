'use strict';
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { getPlan } = require('../config/plans');
const Organization = require('../models/Organization');
const User = require('../models/User');
const Session = require('../models/Session');
const AuditLog = require('../models/AuditLog');
const { signAccessToken, newRefreshToken, hashToken } = require('../lib/tokens');
const { unauthorized, badRequest, conflict } = require('../lib/errors');
const { authenticate } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimits');
const validate = require('../middleware/validate');
const s = require('../schemas');
const quota = require('../services/ai/quota');

const COOKIE = 'ps_rt';
const BCRYPT_ROUNDS = 12;
// Compared against when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

function orgPublic(org) {
  return {
    id: org._id.toString(),
    name: org.name,
    province: org.province,
    operatorLicenceNumber: org.operatorLicenceNumber || '',
    phone: org.phone || '',
    email: org.email || '',
    address: org.address || '',
    plan: org.plan,
    planDetails: getPlan(org.plan),
    planStatus: org.planStatus,
    trialEndsAt: org.trialEndsAt,
    settings: org.settings,
    billing: org.billing,
  };
}

async function issueSession(req, res, user, org, remember = true) {
  const refresh = newRefreshToken();
  const days = remember ? env.REFRESH_TOKEN_DAYS : 1;
  await Session.create({
    userId: user._id,
    tokenHash: hashToken(refresh),
    expiresAt: new Date(Date.now() + days * 86400000),
    userAgent: String(req.get('user-agent') || '').slice(0, 300),
    ip: req.ip,
  });
  res.cookie(COOKIE, refresh, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: 'strict',
    path: '/api/auth',
    ...(remember ? { maxAge: days * 86400000 } : {}),
  });
  res.json({ accessToken: signAccessToken(user), user: user.toPublic(), org: orgPublic(org) });
}

router.post('/register', authLimiter, validate(s.register), async (req, res) => {
  const b = req.body;
  if (await User.exists({ email: b.email })) throw conflict('An account with this email already exists');

  const org = await Organization.create({
    name: b.companyName,
    province: b.province,
    operatorLicenceNumber: b.operatorLicenceNumber,
    email: b.email,
    plan: 'trial',
    planStatus: 'trialing',
    trialEndsAt: new Date(Date.now() + getPlan('trial').trialDays * 86400000),
  });
  let user;
  try {
    user = await User.create({
      orgId: org._id,
      name: b.name,
      email: b.email,
      passwordHash: await bcrypt.hash(b.password, BCRYPT_ROUNDS),
      role: 'owner',
      lastLoginAt: new Date(),
    });
  } catch (err) {
    await Organization.deleteOne({ _id: org._id });
    throw err;
  }
  await AuditLog.record(user, 'org.created', { entity: 'Organization', entityId: org._id, summary: org.name });
  res.status(201);
  await issueSession(req, res, user, org, true);
});

router.post('/login', authLimiter, validate(s.login), async (req, res) => {
  const user = await User.findOne({ email: req.body.email }).select('+passwordHash');
  const ok = await bcrypt.compare(req.body.password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !ok) throw unauthorized('Incorrect email or password');
  if (!user.active) throw unauthorized('This account has been deactivated. Contact your company administrator.');
  const org = await Organization.findById(user.orgId);
  if (!org) throw unauthorized('Account unavailable');
  user.lastLoginAt = new Date();
  await user.save();
  await issueSession(req, res, user, org, req.body.remember !== false);
});

router.post('/refresh', async (req, res) => {
  const token = req.cookies && req.cookies[COOKIE];
  if (!token) return res.status(204).end(); // anonymous visitor: nothing to restore
  // Rotation: the presented token is consumed whether or not it is still valid.
  const session = await Session.findOneAndDelete({ tokenHash: hashToken(token) });
  if (!session || session.expiresAt < new Date()) {
    res.clearCookie(COOKIE, { path: '/api/auth' });
    throw unauthorized('Session expired');
  }
  const user = await User.findById(session.userId);
  const org = user && (await Organization.findById(user.orgId));
  if (!user || !user.active || !org) {
    res.clearCookie(COOKIE, { path: '/api/auth' });
    throw unauthorized('Account unavailable');
  }
  const remaining = session.expiresAt - Date.now();
  await issueSession(req, res, user, org, remaining > 2 * 86400000);
});

router.post('/logout', async (req, res) => {
  const token = req.cookies && req.cookies[COOKIE];
  if (token) await Session.deleteOne({ tokenHash: hashToken(token) });
  res.clearCookie(COOKIE, { path: '/api/auth' });
  res.status(204).end();
});

router.post('/logout-all', authenticate, async (req, res) => {
  req.user.tokenVersion = (req.user.tokenVersion || 0) + 1;
  await req.user.save();
  await Session.deleteMany({ userId: req.user._id });
  res.clearCookie(COOKIE, { path: '/api/auth' });
  res.status(204).end();
});

router.get('/me', authenticate, async (req, res) => {
  res.json({ user: req.user.toPublic(), org: orgPublic(req.org), ai: await quota.snapshot(req.org, req.user) });
});

router.patch('/me', authenticate, validate(s.updateProfile), async (req, res) => {
  Object.assign(req.user, req.body);
  await req.user.save();
  res.json({ user: req.user.toPublic() });
});

router.post('/change-password', authenticate, validate(s.changePassword), async (req, res) => {
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (!(await bcrypt.compare(req.body.currentPassword, user.passwordHash))) throw badRequest('Current password is incorrect');
  user.passwordHash = await bcrypt.hash(req.body.newPassword, BCRYPT_ROUNDS);
  user.mustChangePassword = false;
  user.tokenVersion = (user.tokenVersion || 0) + 1; // sign out other devices
  await user.save();
  await Session.deleteMany({ userId: user._id });
  await issueSession(req, res, user, req.org, true);
});

module.exports = router;
module.exports.orgPublic = orgPublic;
module.exports.BCRYPT_ROUNDS = BCRYPT_ROUNDS;
