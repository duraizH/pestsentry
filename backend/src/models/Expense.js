'use strict';
const mongoose = require('mongoose');

const { Schema } = mongoose;
const str = (max = 200) => ({ type: String, trim: true, maxlength: max });
const CATEGORIES = ['products', 'equipment', 'vehicle', 'fuel', 'subcontractors', 'wages', 'insurance', 'licences', 'marketing', 'office', 'rent', 'other'];

const ExpenseSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    date: { type: Date, required: true },
    vendor: { ...str(160), required: true },
    category: { type: String, enum: CATEGORIES, default: 'other' },
    amountCents: { type: Number, required: true, min: 1 }, // total paid, tax included
    taxCents: { type: Number, default: 0, min: 0 }, // GST/HST/QST part, for input tax credits
    reference: str(120),
    notes: str(1000),
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
ExpenseSchema.index({ orgId: 1, date: -1 });

module.exports = mongoose.model('Expense', ExpenseSchema);
module.exports.CATEGORIES = CATEGORIES;
