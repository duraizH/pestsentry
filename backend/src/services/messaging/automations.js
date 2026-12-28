'use strict';
const Customer = require('../../models/Customer');
const Invoice = require('../../models/Invoice');
const Message = require('../../models/Message');
const Record = require('../../models/Record');
const { DAY, today, todayKey, addDays, addMonths, daysBetween } = require('../../lib/dates');
const { eligibleFilter } = require('./consent');
const { queueEmail, assertCanSend } = require('./send');
const { reminderText } = require('./template');

/** Date of the last completed service per customer. */
async function lastServices(orgId, customerIds) {
  const rows = await Record.aggregate([
    { $match: { orgId, status: 'completed', customerId: customerIds ? { $in: customerIds } : { $ne: null } } },
    { $sort: { 'service.date': -1 } },
    { $group: { _id: '$customerId', date: { $first: '$service.date' }, recordId: { $first: '$_id' } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r]));
}

/** Everything due to go out for a company today, before removing what was already sent. */
async function collect(org) {
  const a = org.automations;
  const now = today(org);
  const due = [];

  if (a.invoiceDueSoon.enabled) {
    const list = await Invoice.find({ orgId: org._id, status: 'open', dueDate: { $gte: now, $lte: addDays(now, a.invoiceDueSoon.days) }, issuedAt: { $lte: addDays(new Date(), -1) } }); // never on the heels of the invoice itself
    for (const invoice of list) due.push({ rule: 'invoiceDueSoon', kind: 'reminder', invoice, customerId: invoice.customerId, key: `duesoon:${invoice._id}` });
  }

  if (a.invoiceOverdue.enabled) {
    const steps = [...a.invoiceOverdue.days].sort((x, y) => x - y);
    const list = steps.length ? await Invoice.find({ orgId: org._id, status: 'open', dueDate: { $lte: addDays(now, -steps[0]) } }) : [];
    const earlier = new Map(); // invoice -> reminders already sent
    for (const m of await Message.find({ orgId: org._id, invoiceId: { $in: list.map((i) => i._id) }, rule: 'invoiceOverdue' }).select('invoiceId dedupeKey createdAt').lean()) {
      const k = String(m.invoiceId);
      earlier.set(k, [...(earlier.get(k) || []), { step: Number(m.dedupeKey.split(':')[2]), at: m.createdAt }]);
    }
    for (const invoice of list) {
      // Only the latest step reached: turning this on never sends a backlog of three emails at once.
      const step = steps.filter((d) => d <= daysBetween(invoice.dueDate, now)).pop();
      // Changing the days must not remind the same person again straight away.
      if ((earlier.get(String(invoice._id)) || []).some((m) => m.step >= step || Date.now() - m.at < DAY)) continue;
      due.push({ rule: 'invoiceOverdue', kind: 'reminder', invoice, customerId: invoice.customerId, key: `overdue:${invoice._id}:${step}` });
    }
  }

  if (a.followUp.enabled) {
    const list = await Record.find({
      orgId: org._id, status: 'completed', customerId: { $ne: null }, 'followUp.required': true,
      'followUp.date': { $gte: now, $lte: addDays(now, a.followUp.days) },
    }).select('customerId followUp');
    for (const r of list) {
      due.push({ rule: 'followUp', kind: 'reminder', recordId: r._id, visitDate: r.followUp.date, customerId: r.customerId, key: `followup:${r._id}:${r.followUp.date.toISOString().slice(0, 10)}` });
    }
  }

  if (a.serviceDue.enabled && org.address) {
    const eligible = await Customer.find({ ...(await eligibleFilter(org._id)), status: { $ne: 'lead' } }).select('_id').lean();
    const last = await lastServices(org._id, eligible.map((c) => c._id));
    const latest = addMonths(now, -a.serviceDue.months);
    const earliest = addMonths(latest, -2); // skip people who left long ago
    for (const [customerId, s] of last) {
      if (s.date <= latest && s.date >= earliest) {
        due.push({ rule: 'serviceDue', kind: 'marketing', customerId, recordId: s.recordId, lastService: s.date, key: `servicedue:${customerId}:${s.recordId}` });
      }
    }
  }

  const customers = await Customer.find({ orgId: org._id, archived: false, _id: { $in: due.map((d) => d.customerId) } });
  const byId = new Map(customers.map((c) => [String(c._id), c]));
  const used = new Set(await Message.distinct('dedupeKey', { orgId: org._id, dedupeKey: { $in: due.map((d) => d.key) } }));
  return due
    .map((d) => ({ ...d, customer: byId.get(String(d.customerId)) }))
    .filter((d) => d.customer && (d.invoice?.billTo.email || d.customer.email) && !used.has(d.key));
}

function toMessage(org, d) {
  return {
    org,
    kind: d.kind,
    rule: d.rule,
    customerId: d.customer._id,
    invoiceId: d.invoice && d.invoice._id,
    recordId: d.recordId,
    to: d.customer.email || d.invoice?.billTo.email, // the customer page has the current address
    ...reminderText(d.rule, { org, customer: d.customer, invoice: d.invoice, lastService: d.lastService, visitDate: d.visitDate }),
    dedupeKey: d.key,
  };
}

/** Queue every reminder that is due. The dedupe key makes a second run harmless. */
async function runAutomations(org) {
  const due = await collect(org);
  if (!due.length) return 0;
  assertCanSend(org, 'reminder');
  let queued = 0;
  for (const d of due) if (await queueEmail(toMessage(org, d))) queued += 1;
  return queued;
}

async function previewAutomations(org) {
  const due = await collect(org);
  return due.map((d) => {
    const m = toMessage(org, d);
    return { rule: d.rule, customerId: d.customer._id, customer: d.customer.name, to: m.to, subject: m.subject, body: m.body };
  });
}

module.exports = { runAutomations, previewAutomations, lastServices, todayKey };
