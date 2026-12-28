'use strict';
const mongoose = require('mongoose');

const { Schema } = mongoose;
const str = (max = 200) => ({ type: String, trim: true, maxlength: max });
const ref = (name) => ({ type: Schema.Types.ObjectId, ref: name });

// Every contact with a customer. Outgoing email is queued here and delivered
// by the worker; calls, texts and notes are logged by hand.
const MessageSchema = new Schema(
  {
    orgId: { ...ref('Organization'), required: true },
    customerId: ref('Customer'),
    invoiceId: ref('Invoice'),
    recordId: ref('Record'),
    campaignId: ref('Campaign'),
    channel: { type: String, enum: ['email', 'call', 'sms', 'note', 'visit'], default: 'email' },
    direction: { type: String, enum: ['outbound', 'inbound'], default: 'outbound' },
    kind: { type: String, enum: ['manual', 'invoice', 'receipt', 'statement', 'reminder', 'marketing', 'campaign', 'test'], default: 'manual' },
    to: str(200),
    subject: str(200),
    body: str(20000),
    // queued → sending → sent | simulated | failed | skipped; `logged` for calls and notes
    status: { type: String, enum: ['queued', 'sending', 'sent', 'simulated', 'failed', 'skipped', 'logged'], default: 'queued' },
    error: str(500),
    attempts: { type: Number, default: 0 },
    nextAttemptAt: Date,
    lockedAt: Date,
    sentAt: Date,
    // Guarantees a given reminder or campaign reaches a customer at most once.
    dedupeKey: String,
    rule: str(40), // which automatic reminder, so its text can be refreshed on delivery
    by: ref('User'),
    byName: str(120),
  },
  { timestamps: true },
);

MessageSchema.index({ dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } });
MessageSchema.index({ status: 1, nextAttemptAt: 1 });
MessageSchema.index({ orgId: 1, createdAt: -1 });
MessageSchema.index({ orgId: 1, customerId: 1, createdAt: -1 });
MessageSchema.index({ orgId: 1, invoiceId: 1, createdAt: -1 });
MessageSchema.index({ orgId: 1, campaignId: 1, status: 1 });

module.exports = mongoose.model('Message', MessageSchema);
