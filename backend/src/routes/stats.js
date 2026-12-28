'use strict';
const router = require('express').Router();
const Record = require('../models/Record');

// Dashboard numbers in a single aggregation round-trip.
router.get('/', async (req, res) => {
  const isAdmin = req.user.role === 'owner' || req.user.role === 'admin';
  const match = { orgId: req.org._id, ...(isAdmin ? {} : { technicianId: req.user._id }) };
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const weekAhead = new Date(now.getTime() + 7 * 86400000);
  const yearAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1);

  const [agg] = await Record.aggregate([
    { $match: match },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              all: { $sum: 1 },
              drafts: { $sum: { $cond: [{ $eq: ['$status', 'draft'] }, 1, 0] } },
              completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
              thisMonth: { $sum: { $cond: [{ $gte: ['$createdAt', monthStart] }, 1, 0] } },
            },
          },
        ],
        pests: [
          { $match: { createdAt: { $gte: yearAgo }, status: { $ne: 'void' } } },
          { $unwind: '$service.targetPests' },
          { $group: { _id: { $toLower: '$service.targetPests' }, count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 6 },
        ],
        monthly: [
          { $match: { createdAt: { $gte: yearAgo }, status: { $ne: 'void' } } },
          { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } }, count: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ],
        followUps: [
          { $match: { status: 'completed', 'followUp.required': true, 'followUp.date': { $lte: weekAhead } } },
          { $sort: { 'followUp.date': 1 } },
          { $limit: 8 },
          { $project: { jobNumber: 1, 'followUp.date': 1, 'customer.name': 1, 'site.street': 1, 'site.city': 1, 'service.targetPests': 1 } },
        ],
      },
    },
  ]);

  res.json({
    totals: agg.totals[0] || { all: 0, drafts: 0, completed: 0, thisMonth: 0 },
    pests: agg.pests.map((p) => ({ pest: p._id, count: p.count })),
    monthly: agg.monthly.map((m) => ({ month: m._id, count: m.count })),
    followUps: agg.followUps.map((f) => ({ ...f, id: f._id.toString() })),
  });
});

module.exports = router;
