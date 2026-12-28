'use strict';
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const env = require('../config/env');

// Short-window burst protection. These counters live in process memory, so
// with N instances the effective ceiling is N times higher; the business
// limits (AI quotas, seats) are enforced in MongoDB and are exact. For a
// shared store, plug `rate-limit-redis` into `store` below.
const common = {
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => env.isTest,
  handler: (_req, res, _next, options) =>
    res.status(options.statusCode).json({ error: 'Too many requests, slow down and try again shortly.' }),
};

const apiLimiter = rateLimit({ ...common, windowMs: 60_000, limit: 300 });

const authLimiter = rateLimit({
  ...common,
  windowMs: 15 * 60_000,
  limit: 20,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}:${String((req.body && req.body.email) || '').toLowerCase()}`,
});

const aiLimiter = rateLimit({
  ...common,
  windowMs: 60_000,
  limit: 6,
  keyGenerator: (req) => (req.user ? `u:${req.user._id}` : ipKeyGenerator(req.ip)),
});

// Customer-facing links carry an unguessable token; this only slows scanning.
const publicLimiter = rateLimit({ ...common, windowMs: 60_000, limit: 60 });

const mailLimiter = rateLimit({
  ...common,
  windowMs: 60_000,
  limit: 30,
  keyGenerator: (req) => (req.user ? `m:${req.user.orgId}` : ipKeyGenerator(req.ip)),
});

module.exports = { publicLimiter, mailLimiter, apiLimiter, authLimiter, aiLimiter };
