'use strict';
const User = require('../models/User');
const Organization = require('../models/Organization');
const { verifyAccessToken } = require('../lib/tokens');
const { unauthorized, forbidden } = require('../lib/errors');

/**
 * Verify the Bearer access token, then load the user and organization. The DB
 * lookup is deliberate: a deactivated technician or a bumped tokenVersion
 * locks the account out on the very next request, not when the token expires.
 */
async function authenticate(req, _res, next) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw unauthorized();

  let claims;
  try {
    claims = verifyAccessToken(token);
  } catch (err) {
    throw unauthorized(err.name === 'TokenExpiredError' ? 'Session expired' : 'Invalid token');
  }

  const [user, org] = await Promise.all([User.findById(claims.sub), Organization.findById(claims.org)]);
  if (!user || !org || !user.active || user.orgId.toString() !== org._id.toString()) throw unauthorized('Account unavailable');
  if ((user.tokenVersion || 0) !== (claims.tv || 0)) throw unauthorized('Session revoked');

  req.user = user;
  req.org = org;
  next();
}

const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) throw forbidden();
  next();
};

const requireAdmin = requireRole('owner', 'admin');

module.exports = { authenticate, requireRole, requireAdmin };
