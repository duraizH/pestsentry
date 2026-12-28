'use strict';
const mongoose = require('mongoose');

const { Schema } = mongoose;
const str = (max = 200) => ({ type: String, trim: true, maxlength: max });

const ApplicationSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product' },
    productName: str(160),
    pcpNumber: str(20),
    activeIngredient: str(200),
    amount: { type: Number, min: 0 },
    unit: str(20),
    concentration: str(60),
    method: str(120),
    locations: str(600),
    areaTreated: str(60),
  },
  { _id: false },
);

const PhotoSchema = new Schema(
  { path: { type: String, required: true }, caption: str(200), addedAt: { type: Date, default: Date.now } },
  { _id: false },
);

// A single service visit: what was found, what was applied where, and what
// the customer was told. Completed records are locked; later changes are
// stored as amendments, and records are kept for the province's retention period.
const RecordSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    technicianId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer' },
    jobNumber: { type: String, required: true },
    status: { type: String, enum: ['draft', 'completed', 'void'], default: 'draft' },

    serviceType: { type: String, enum: ['residential', 'commercial', 'multi_unit', 'food_service', 'industrial', 'institutional', 'other'], default: 'residential' },
    premisesDescription: str(300),

    site: {
      street: str(200),
      unit: str(40),
      city: str(100),
      province: str(4),
      postal: str(12),
      lat: Number,
      lng: Number,
    },

    customer: { name: str(160), phone: str(40), email: str(200) },

    service: {
      date: Date,
      startTime: str(8),
      endTime: str(8),
      visitType: { type: String, enum: ['initial', 'follow_up', 'routine', 'emergency', 'inspection'], default: 'initial' },
      targetPests: [str(80)],
      activityLevel: { type: String, enum: ['none', 'low', 'moderate', 'heavy'], default: 'low' },
      observations: str(2000),
      conduciveConditions: str(1000),
    },

    applications: { type: [ApplicationSchema], default: [] },
    nonChemical: { type: [str(120)], default: [] },

    customerPrecautions: {
      reentryInterval: str(120),
      instructions: str(1000),
    },

    followUp: { required: { type: Boolean, default: false }, date: Date, notes: str(500) },

    // Snapshots taken when the record is created/completed so that later
    // profile edits never rewrite history.
    applicator: { name: str(120), licenceNumber: str(60) },
    operator: { companyName: str(160), licenceNumber: str(60) },

    photos: { type: [PhotoSchema], default: [] },
    notes: str(2000),

    signature: {
      name: str(160),
      signedAt: Date,
      image: { type: String, maxlength: 300000 }, // PNG data URL from the signature pad
    },

    narrative: {
      summary: str(1500),
      findings: [str(300)],
      recommendations: [str(300)],
      customerNote: str(600),
      inputHash: String,
      model: String,
      generatedAt: Date,
      generatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
      regenerations: { type: Number, default: 0 },
      editedByUser: { type: Boolean, default: false },
    },

    completedAt: Date,
    retainUntil: Date,
    amendments: [
      {
        _id: false,
        at: { type: Date, default: Date.now },
        by: { type: Schema.Types.ObjectId, ref: 'User' },
        byName: str(120),
        reason: str(500),
        fields: [String],
      },
    ],
    voided: { at: Date, by: { type: Schema.Types.ObjectId, ref: 'User' }, reason: str(500) },

    // Original v1 document, kept by the migration script.
    legacy: { type: Schema.Types.Mixed, select: false },
  },
  { timestamps: true },
);

RecordSchema.index({ orgId: 1, jobNumber: 1 }, { unique: true });
RecordSchema.index({ orgId: 1, createdAt: -1 });
RecordSchema.index({ orgId: 1, technicianId: 1, createdAt: -1 });
RecordSchema.index({ orgId: 1, status: 1, 'service.date': -1 });
RecordSchema.index({ orgId: 1, 'followUp.required': 1, 'followUp.date': 1 });

RecordSchema.index({ orgId: 1, customerId: 1, 'service.date': -1 });

module.exports = mongoose.model('Record', RecordSchema);
