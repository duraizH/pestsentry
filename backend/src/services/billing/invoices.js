'use strict';
const Organization = require('../../models/Organization');
const Customer = require('../../models/Customer');
const Invoice = require('../../models/Invoice');
const { computeTotals, formatCents } = require('../../lib/money');
const { today, daysBetween, longDate } = require('../../lib/dates');
const { firstName } = require('../messaging/template');
const { badRequest, conflict } = require('../../lib/errors');

const formatAddress = (a = {}) => (!a.street && !a.city ? '' : // a province on its own is only a form default
  [[a.unit && `Unit ${a.unit}`, a.street].filter(Boolean).join(', '), [a.city, a.province, a.postal].filter(Boolean).join(' ')].filter(Boolean).join(', '));

const billTo = (c) => ({ name: c.name, contactName: c.contactName, email: c.email, phone: c.phone, address: formatAddress(c.billing) });

function recalc(inv) {
  Object.assign(inv, computeTotals(inv.toObject ? inv.toObject() : inv));
  inv.paidCents = (inv.payments || []).reduce((n, p) => n + p.amountCents, 0);
  inv.balanceCents = inv.totalCents - inv.paidCents;
}

/** What people call it: overdue and partly paid are derived, never stored. */
function displayStatus(inv, org) {
  if (inv.status !== 'open') return inv.status;
  if (inv.dueDate < today(org)) return 'overdue';
  if (inv.paidCents > 0) return 'partial';
  if (inv.viewedAt) return 'viewed';
  return inv.sentAt ? 'sent' : 'open';
}

function invoiceOut(inv, org) {
  const o = inv.toObject ? inv.toObject() : { ...inv };
  const status = displayStatus(o, org);
  return {
    ...o,
    id: o._id.toString(),
    displayStatus: status,
    daysOverdue: status === 'overdue' ? daysBetween(o.dueDate, today(org)) : 0,
  };
}

/** Fill gaps in a draft from Settings, so a tax number added later still reaches it. */
function completeDraft(inv, org) {
  for (const t of inv.taxes) if (!t.number) t.number = (org.billing.taxes || []).find((x) => x.name === t.name)?.number;
  if (inv.paymentInstructions === undefined) // an empty text means it was removed on purpose
    inv.paymentInstructions = org.billing.paymentInstructions;
  recalc(inv);
}

/** Turn a draft into a real invoice: number it and freeze who it is from and to. */
async function issue(inv, org) {
  if (inv.status !== 'draft') return;
  if (!inv.items.length) throw badRequest('Add at least one line before sending');
  completeDraft(inv, org);
  if (inv.totalCents <= 0) throw badRequest('The total must be more than $0');
  const customer = await Customer.findOne({ _id: inv.customerId, orgId: org._id });
  if (!customer || customer.archived) throw badRequest('This customer is archived. Restore them before invoicing.');
  inv.billTo = billTo(customer);
  inv.from = { name: org.name, address: org.address, phone: org.phone, email: org.email };
  await inv.validate();
  // Win the draft first, then take a number: a double click must not leave a gap in the sequence.
  const mine = await Invoice.updateOne(
    { _id: inv._id, status: 'draft', __v: inv.__v, $or: [{ issuingAt: null }, { issuingAt: { $lt: new Date(Date.now() - 60000) } }] },
    { $set: { issuingAt: new Date() } },
  );
  if (!mine.modifiedCount) throw conflict('Someone else is changing or issuing this invoice. Refresh and try again.');
  inv.number = await Organization.nextInvoiceNumber(org._id);
  inv.status = 'open';
  inv.issuedAt = new Date();
  await inv.save();
}

function applyPaymentState(inv) {
  recalc(inv);
  inv.status = inv.balanceCents <= 0 ? 'paid' : 'open';
}

/** Default email wording; the sender can edit it before it goes out. */
function invoiceEmail(inv, org, customer) {
  const name = firstName(customer);
  const settled = inv.status === 'paid';
  const news = settled ? `Here is a copy of invoice ${inv.number} for ${formatCents(inv.totalCents)}. It is paid in full, so nothing is owing.`
    : inv.paidCents > 0 ? `Your balance on invoice ${inv.number} is ${formatCents(inv.balanceCents)}, due ${longDate(inv.dueDate)}.`
      : `Your invoice for ${formatCents(inv.balanceCents)} is ready and is due ${longDate(inv.dueDate)}.`;
  return {
    subject: `Invoice ${inv.number || ''} from ${org.name}`.replace(/\s+/g, ' '),
    body: `Hi ${name},\n\nThank you for choosing ${org.name}. ${news} A PDF copy is attached.\n\nQuestions? Just reply to this email.`,
  };
}

const outstanding = (orgId, extra = {}) => Invoice.find({ orgId, status: 'open', ...extra });

module.exports = { formatAddress, billTo, recalc, displayStatus, invoiceOut, completeDraft, issue, applyPaymentState, invoiceEmail, outstanding };
