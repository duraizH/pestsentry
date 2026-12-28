'use strict';
const mongoose = require('mongoose');

// Ledger of every AI request: who asked, for which record, what it cost, and
// whether it was served from cache, blocked or flagged. Owners see this on the
// Team page, so misuse is visible.
const AiUsageSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    recordId: { type: mongoose.Schema.Types.ObjectId, ref: 'Record' },
    outcome: {
      type: String,
      enum: ['generated', 'cached', 'blocked', 'quota_exceeded', 'failed'],
      required: true,
    },
    model: String,
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
    latencyMs: Number,
    flagged: { type: Boolean, default: false },
    flagReason: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

AiUsageSchema.index({ orgId: 1, createdAt: -1 });
AiUsageSchema.index({ orgId: 1, userId: 1, createdAt: -1 });
AiUsageSchema.index({ orgId: 1, flagged: 1, createdAt: -1 });

module.exports = mongoose.model('AiUsage', AiUsageSchema);
