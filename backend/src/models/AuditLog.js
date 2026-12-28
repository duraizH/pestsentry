'use strict';
const mongoose = require('mongoose');

const AuditLogSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    actorName: String,
    action: { type: String, required: true }, // e.g. record.completed, team.deactivated
    entity: String,
    entityId: mongoose.Schema.Types.ObjectId,
    summary: String,
    meta: mongoose.Schema.Types.Mixed,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

AuditLogSchema.index({ orgId: 1, createdAt: -1 });
AuditLogSchema.index({ orgId: 1, entity: 1, entityId: 1, createdAt: -1 });

const AuditLog = mongoose.model('AuditLog', AuditLogSchema);

AuditLog.record = function recordEvent(user, action, { entity, entityId, summary, meta } = {}) {
  return AuditLog.create({
    orgId: user.orgId,
    actorId: user._id,
    actorName: user.name,
    action,
    entity,
    entityId,
    summary,
    meta,
  });
};

module.exports = AuditLog;
