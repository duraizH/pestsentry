'use strict';
const crypto = require('node:crypto');
const mongoose = require('mongoose');

const { Schema } = mongoose;
const str = (max = 200) => ({ type: String, trim: true, maxlength: max });
const cents = { type: Number, default: 0, validate: { validator: Number.isInteger, message: 'Amounts must be whole cents' } };

const InvoiceSchema = new Schema(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },
    recordId: { type: Schema.Types.ObjectId, ref: 'Record' },
    // Assigned when the invoice is issued, so deleted drafts leave no gaps.
    number: String,
    status: { type: String, enum: ['draft', 'open', 'paid', 'void'], default: 'draft' },
    issueDate: { type: Date, required: true },
    dueDate: { type: Date, required: true },

    // Copied at issue so later profile edits never rewrite a sent invoice.
    billTo: { name: str(160), contactName: str(160), email: str(200), phone: str(40), address: str(400) },
    from: { name: str(160), address: str(300), phone: str(40), email: str(200) },
    serviceAddress: str(400),
    province: str(4),

    items: [{ _id: false, description: str(500), quantity: { type: Number, min: 0 }, unitCents: cents, taxable: { type: Boolean, default: true } }],
    discount: { type: { type: String, enum: ['none', 'percent', 'amount'], default: 'none' }, value: { type: Number, min: 0, default: 0 } }, // percent, or cents
    taxes: [{ _id: false, name: str(20), rate: Number, number: str(40) }],

    subtotalCents: cents,
    discountCents: cents,
    taxLines: [{ _id: false, name: String, rate: Number, number: String, cents: Number }],
    taxCents: cents,
    totalCents: cents,
    paidCents: cents,
    balanceCents: cents,

    payments: [
      {
        amountCents: { type: Number, required: true, min: 1 },
        method: { type: String, enum: ['etransfer', 'cash', 'cheque', 'card', 'bank', 'other'], default: 'etransfer' },
        date: { type: Date, required: true },
        reference: str(120),
        by: { type: Schema.Types.ObjectId, ref: 'User' },
        byName: str(120),
        at: { type: Date, default: Date.now },
      },
    ],

    notes: str(2000),
    paymentInstructions: str(1000),
    token: { type: String, default: () => crypto.randomBytes(32).toString('base64url') },
    issuingAt: Date, // short lock, so two clicks never use up two numbers
    issuedAt: Date,
    sentAt: Date,
    viewedAt: Date,
    voided: { at: Date, byName: str(120), reason: str(500) },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, optimisticConcurrency: true }, // two people recording a payment at once: the second gets a 409
);

InvoiceSchema.index({ orgId: 1, number: 1 }, { unique: true, partialFilterExpression: { number: { $type: 'string' } } });
InvoiceSchema.index({ token: 1 }, { unique: true });
InvoiceSchema.index({ orgId: 1, status: 1, dueDate: 1 });
InvoiceSchema.index({ orgId: 1, issueDate: -1 });
InvoiceSchema.index({ orgId: 1, customerId: 1, issueDate: -1 });
InvoiceSchema.index({ orgId: 1, recordId: 1 });
InvoiceSchema.index({ orgId: 1, 'payments.date': 1 });

module.exports = mongoose.model('Invoice', InvoiceSchema);
