'use strict';
const env = require('../../config/env');
const { getPlan } = require('../../config/plans');
const Counter = require('../../models/Counter');

const monthKey = (d = new Date()) => d.toISOString().slice(0, 7); // 2026-12 (UTC)
const dayKey = (d = new Date()) => d.toISOString().slice(0, 10); // 2026-12-21 (UTC)

const orgKey = (orgId, d) => `ai:org:${orgId}:${monthKey(d)}`;
const userKey = (userId, d) => `ai:user:${userId}:${dayKey(d)}`;

function orgMonthlyLimit(org) {
  return org.aiMonthlyLimitOverride != null ? org.aiMonthlyLimitOverride : getPlan(org.plan).aiSummariesPerMonth;
}

function userDailyLimit(user) {
  return user.aiDailyLimit != null ? user.aiDailyLimit : env.AI_USER_DAILY_LIMIT;
}

const inDays = (n) => new Date(Date.now() + n * 86400000);

/**
 * Reserve one AI summary for this user and organization. Returns
 * { ok: true, release } or { ok: false, scope: 'org' | 'user', limit }.
 * `release` gives the units back if the provider call fails.
 */
async function reserve(org, user) {
  const oKey = orgKey(org._id);
  const uKey = userKey(user._id);
  const oLimit = orgMonthlyLimit(org);
  const uLimit = userDailyLimit(user);

  if (!(await Counter.take(oKey, oLimit, inDays(62)))) return { ok: false, scope: 'org', limit: oLimit };
  if (!(await Counter.take(uKey, uLimit, inDays(3)))) {
    await Counter.giveBack(oKey);
    return { ok: false, scope: 'user', limit: uLimit };
  }
  return {
    ok: true,
    release: () => Promise.all([Counter.giveBack(oKey), Counter.giveBack(uKey)]),
  };
}

async function snapshot(org, user) {
  const [orgUsed, userUsed] = await Promise.all([Counter.read(orgKey(org._id)), Counter.read(userKey(user._id))]);
  return {
    month: monthKey(),
    orgUsed,
    orgLimit: orgMonthlyLimit(org),
    userUsedToday: userUsed,
    userDailyLimit: userDailyLimit(user),
  };
}

module.exports = { reserve, snapshot, orgKey, userKey, orgMonthlyLimit, userDailyLimit, monthKey, dayKey };
