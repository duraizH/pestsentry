'use strict';
const mongoose = require('mongoose');
const { PROVINCE_CODES } = require('../config/provinces');

// A pest control company (the paying customer). Every other document belongs
// to exactly one organization, and every query is scoped by orgId.
const OrganizationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    province: { type: String, enum: PROVINCE_CODES, default: 'ON' },
    operatorLicenceNumber: { type: String, trim: true, maxlength: 60 },
    phone: { type: String, trim: true, maxlength: 40 },
    email: { type: String, trim: true, lowercase: true, maxlength: 200 },
    address: { type: String, trim: true, maxlength: 300 },

    plan: { type: String, enum: ['trial', 'solo', 'team', 'business'], default: 'trial' },
    planStatus: { type: String, enum: ['trialing', 'active', 'past_due', 'canceled'], default: 'trialing' },
    trialEndsAt: { type: Date },
    aiMonthlyLimitOverride: { type: Number, min: 0 },

    settings: {
      aiEnabled: { type: Boolean, default: true },
      // When false only owners/admins can generate AI summaries.
      aiForTechnicians: { type: Boolean, default: true },
    },

    billing: {
      chargeTax: { type: Boolean, default: true },
      taxes: [{ _id: false, name: { type: String, trim: true, maxlength: 20 }, rate: { type: Number, min: 0, max: 30 }, number: { type: String, trim: true, maxlength: 40 } }],
      termsDays: { type: Number, default: 14, min: 0, max: 180 },
      invoicePrefix: { type: String, default: 'INV', trim: true, maxlength: 8 },
      paymentInstructions: { type: String, trim: true, maxlength: 1000 },
      footerNote: { type: String, trim: true, maxlength: 1000 },
      services: [{ _id: false, name: { type: String, trim: true, maxlength: 160 }, priceCents: { type: Number, min: 0 } }],
    },
    // Automatic emails. Everything is off until the company turns it on.
    automations: {
      invoiceDueSoon: { enabled: { type: Boolean, default: false }, days: { type: Number, default: 3 } },
      invoiceOverdue: { enabled: { type: Boolean, default: false }, days: { type: [Number], default: () => [3, 10, 21] } },
      followUp: { enabled: { type: Boolean, default: false }, days: { type: Number, default: 2 } },
      serviceDue: { enabled: { type: Boolean, default: false }, months: { type: Number, default: 6 } },
    },
    customerLockAt: { type: Date, select: false }, // one customer import at a time
    invoiceCounter: { type: Number, default: 0 },

    // Monotonic counter for human-readable job numbers (PS-2026-000123).
    jobCounter: { type: Number, default: 0 },
  },
  { timestamps: true },
);

OrganizationSchema.statics.nextJobNumber = async function nextJobNumber(orgId) {
  const org = await this.findByIdAndUpdate(orgId, { $inc: { jobCounter: 1 } }, { new: true, projection: { jobCounter: 1 } });
  return `PS-${new Date().getFullYear()}-${String(org.jobCounter).padStart(6, '0')}`;
};

OrganizationSchema.statics.nextInvoiceNumber = async function nextInvoiceNumber(orgId) {
  const org = await this.findByIdAndUpdate(orgId, { $inc: { invoiceCounter: 1 } }, { new: true, projection: { invoiceCounter: 1, billing: 1 } });
  return `${(org.billing && org.billing.invoicePrefix) || 'INV'}-${String(org.invoiceCounter).padStart(5, '0')}`;
};

module.exports = mongoose.model('Organization', OrganizationSchema);
