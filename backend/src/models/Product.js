'use strict';
const mongoose = require('mongoose');

// A company's catalogue of registered products. Technicians pick from this
// list, so the name and PCP number on a record are always spelled the same way.
const ProductSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    pcpNumber: { type: String, trim: true, maxlength: 20 },
    activeIngredient: { type: String, trim: true, maxlength: 200 },
    formulation: { type: String, trim: true, maxlength: 80 },
    defaultUnit: { type: String, trim: true, maxlength: 20 },
    notes: { type: String, trim: true, maxlength: 1000 },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true },
);

ProductSchema.index({ orgId: 1, archived: 1, name: 1 });

module.exports = mongoose.model('Product', ProductSchema);
