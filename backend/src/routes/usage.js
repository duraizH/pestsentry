'use strict';
const router = require('express').Router();
const mongoose = require('mongoose');
const AiUsage = require('../models/AiUsage');
const User = require('../models/User');
const quota = require('../services/ai/quota');
const { providerName } = require('../services/ai/summary');

const startOfMonth = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
};

// AI usage for this month. Technicians see their own; owners and admins also
// get a per-person breakdown and the flagged / blocked attempts.
router.get('/', async (req, res) => {
  const snap = await quota.snapshot(req.org, req.user);
  const isAdmin = req.user.role === 'owner' || req.user.role === 'admin';
  const base = { orgId: req.org._id, createdAt: { $gte: startOfMonth() } };
  if (!isAdmin) {
    return res.json({ ...snap, provider: providerName });
  }

  const [byUser, flagged] = await Promise.all([
    AiUsage.aggregate([
      { $match: base },
      {
        $group: {
          _id: '$userId',
          generated: { $sum: { $cond: [{ $eq: ['$outcome', 'generated'] }, 1, 0] } },
          cached: { $sum: { $cond: [{ $eq: ['$outcome', 'cached'] }, 1, 0] } },
          blocked: { $sum: { $cond: [{ $in: ['$outcome', ['blocked', 'quota_exceeded']] }, 1, 0] } },
          flagged: { $sum: { $cond: ['$flagged', 1, 0] } },
          tokens: { $sum: { $add: ['$inputTokens', '$outputTokens'] } },
          distinctRecords: { $addToSet: '$recordId' },
        },
      },
    ]),
    AiUsage.find({ ...base, $or: [{ flagged: true }, { outcome: 'blocked' }] })
      .sort({ createdAt: -1 })
      .limit(25)
      .lean(),
  ]);

  const ids = [...new Set([...byUser.map((u) => String(u._id)), ...flagged.map((f) => String(f.userId))])];
  const users = await User.find({ _id: { $in: ids.map((i) => new mongoose.Types.ObjectId(i)) } }).select('name').lean();
  const names = new Map(users.map((u) => [u._id.toString(), u.name]));

  res.json({
    ...snap,
    provider: providerName,
    byUser: byUser
      .map((u) => ({
        userId: String(u._id),
        name: names.get(String(u._id)) || 'Unknown',
        generated: u.generated,
        cached: u.cached,
        blocked: u.blocked,
        flagged: u.flagged,
        tokens: u.tokens,
        records: u.distinctRecords.length,
        // Many paid generations per record means repeated re-rolling or editing to get new output.
        perRecord: u.distinctRecords.length ? +(u.generated / u.distinctRecords.length).toFixed(2) : 0,
      }))
      .sort((a, b) => b.generated - a.generated),
    flagged: flagged.map((f) => ({
      at: f.createdAt,
      user: names.get(String(f.userId)) || 'Unknown',
      recordId: f.recordId,
      outcome: f.outcome,
      reason: f.flagReason,
    })),
  });
});

module.exports = router;
