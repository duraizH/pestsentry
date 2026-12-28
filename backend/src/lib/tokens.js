'use strict';
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

// Short-lived access tokens (JWT, sent as a Bearer header, kept in memory by the
// web app) plus long-lived opaque refresh tokens (httpOnly cookie, stored only
// as a SHA-256 hash and rotated on every use).

function signAccessToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), org: user.orgId.toString(), role: user.role, tv: user.tokenVersion || 0 },
    env.JWT_SECRET,
    { expiresIn: env.ACCESS_TOKEN_TTL, issuer: 'pestsentry' },
  );
}

function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_SECRET, { issuer: 'pestsentry' });
}

function newRefreshToken() {
  return crypto.randomBytes(48).toString('base64url');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

module.exports = { signAccessToken, verifyAccessToken, newRefreshToken, hashToken };
