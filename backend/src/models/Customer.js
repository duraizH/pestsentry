'use strict';
const crypto = require('node:crypto');
const mongoose = require('mongoose');

const { Schema } = mongoose;
const str = (max = 200) => ({ type: String, trim: true, maxlength: max });
const address = { street: str(200), unit: str(40), city: str(100), province: str(4), postal: str(12) };

// A customer account: who pays, where we work, and what we may email them.
const CustomerSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    type: { type: String, enum: ['residential', 'commercial', 'property_manager'], default: 'residential' },
    status: { type: String, enum: ['lead', 'active', 'inactive'], default: 'active' },
    name: { type: String, required: true, trim: true, maxlength: 160 }, // person or business
    contactName: str(160),
    email: { ...str(200), lowercase: true },
    phone: str(40),
    altPhone: str(40),
    billing: address,
    sites: [{ label: str(80), ...address, accessNotes: str(500) }],
    tags: { type: [str(40)], default: [] },
    source: str(80),
    paymentTermsDays: { type: Number, min: 0, max: 180 }, // unset = company default
    notes: str(4000),

    // CASL: commercial email needs express consent, or implied consent from
    // recent business, which runs out two years after the last service.
    consent: {
      status: { type: String, enum: ['none', 'implied', 'express'], default: 'none' },
      at: Date,
      source: str(200),
    },
    unsubscribedAt: Date,
    unsubToken: { type: String, default: () => crypto.randomBytes(24).toString('base64url') },

    archived: { type: Boolean, default: false },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

CustomerSchema.index({ orgId: 1, archived: 1, name: 1 });
CustomerSchema.index({ orgId: 1, email: 1 });
CustomerSchema.index({ unsubToken: 1 }, { unique: true });

module.exports = mongoose.model('Customer', CustomerSchema);
