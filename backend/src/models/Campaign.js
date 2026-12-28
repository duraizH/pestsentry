'use strict';
const mongoose = require('mongoose');

const { Schema } = mongoose;
const str = (max = 200) => ({ type: String, trim: true, maxlength: max });

const CampaignSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { ...str(120), required: true },
    subject: str(200),
    body: str(10000),
    segment: {
      type: { type: String, enum: ['', 'residential', 'commercial', 'property_manager'], default: '' },
      status: { type: String, enum: ['', 'lead', 'active', 'inactive'], default: '' },
      tag: str(40),
      notServicedMonths: { type: Number, min: 0, max: 60, default: 0 },
    },
    status: { type: String, enum: ['draft', 'scheduled', 'sending', 'sent'], default: 'draft' },
    scheduledFor: Date,
    enqueuedAt: Date,
    sentAt: Date,
    recipients: { type: Number, default: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
CampaignSchema.index({ orgId: 1, createdAt: -1 });
CampaignSchema.index({ status: 1, scheduledFor: 1 });

module.exports = mongoose.model('Campaign', CampaignSchema);
