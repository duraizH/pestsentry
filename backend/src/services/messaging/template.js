'use strict';
const env = require('../../config/env');
const { badRequest } = require('../../lib/errors');
const { formatCents } = require('../../lib/money');
const { longDate } = require('../../lib/dates');

const TAGS = {
  first_name: 'Customer first name',
  customer_name: 'Customer name',
  company_name: 'Your company name',
  company_phone: 'Your phone number',
  last_service_date: 'Date of their last service',
  invoice_number: 'Invoice number',
  amount_due: 'Balance owing',
  due_date: 'Invoice due date',
  invoice_link: 'Link to view the invoice',
};
const CAMPAIGN_TAGS = ['first_name', 'customer_name', 'company_name', 'company_phone', 'last_service_date'];
const TAG_RE = /\{\{\s*(\w+)\s*\}\}/g;

function assertTags(text, allowed = Object.keys(TAGS)) {
  // Matches anything in double braces, so a mistyped {{first name}} is caught here and not mailed as is.
  for (const [, raw] of String(text || '').matchAll(/\{\{([^{}]*)\}\}/g)) {
    const tag = raw.trim();
    if (!allowed.includes(tag)) throw badRequest(`{{${tag}}} can't be used here. Available: ${allowed.map((t) => `{{${t}}}`).join(', ')}`);
  }
}

const invoiceUrl = (invoice) => `${env.APP_URL}/i/${invoice.token}`;
const unsubscribeUrl = (customer) => `${env.APP_URL}/unsubscribe/${customer.unsubToken}`;

function firstName(c) {
  const person = c.contactName || (c.type === 'residential' ? c.name : '');
  return person ? person.split(/\s+/)[0] : 'there';
}

function render(text, { org, customer, invoice, lastService, visitDate }) {
  const values = {
    first_name: customer ? firstName(customer) : 'there',
    customer_name: customer ? customer.name : '',
    company_name: org.name,
    company_phone: org.phone || '',
    last_service_date: lastService ? longDate(lastService) : 'your last visit',
    visit_date: visitDate ? longDate(visitDate) : '',
    ...(invoice && {
      invoice_number: invoice.number,
      amount_due: formatCents(invoice.balanceCents),
      due_date: longDate(invoice.dueDate),
      invoice_link: invoiceUrl(invoice),
    }),
  };
  return String(text || '').replace(TAG_RE, (_m, tag) => values[tag] ?? '');
}

const REMINDERS = {
  invoiceDueSoon: {
    subject: 'Reminder: invoice {{invoice_number}} is due {{due_date}}',
    body: 'Hi {{first_name}},\n\nA quick reminder that invoice {{invoice_number}} for {{amount_due}} is due {{due_date}}.\n\n{{invoice_link}}\n\nAlready paid? Thank you, and please ignore this note.',
  },
  invoiceOverdue: {
    subject: 'Invoice {{invoice_number}} is past due',
    body: 'Hi {{first_name}},\n\nOur records show invoice {{invoice_number}} was due {{due_date}} and has {{amount_due}} owing.\n\n{{invoice_link}}\n\nIf something is wrong with it, reply to this email and we will sort it out.',
  },
  followUp: {
    subject: 'Your follow-up visit with {{company_name}}',
    body: 'Hi {{first_name}},\n\nThis is a reminder of your pest control follow-up visit on {{visit_date}}.\n\nNeed another day? Reply to this email or call {{company_phone}}.',
  },
  serviceDue: {
    subject: 'Time for your next pest check?',
    body: 'Hi {{first_name}},\n\nYour last service with us was {{last_service_date}}. A regular visit catches new activity before it becomes a problem.\n\nReply to this email or call {{company_phone}} to book.',
  },
};

/** Wording of an automatic reminder. Used when it is queued, and again on delivery so amounts are current. */
function reminderText(rule, ctx) {
  const t = REMINDERS[rule];
  // A company without a phone number should not produce "or call ." in the text.
  const fill = (s) => render(ctx.org.phone ? s : s.replace(/ or call \{\{company_phone\}\}/, ''), ctx);
  return { subject: fill(t.subject), body: fill(t.body) };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Plain text to simple, client-safe HTML. A URL alone on its line becomes a button. */
function toHtml(text, { org, button, unsubscribe }) {
  const linkify = (line) => line.replace(/https?:\/\/[^\s<]+/g, (m) => {
    const u = m.replace(/(?:&quot;|&#39;|[.,!?)])+$/, ''); // punctuation after a link is not part of it
    return `<a href="${u}" style="color:#0b7a50">${u}</a>${m.slice(u.length)}`;
  });
  const body = esc(text)
    .split(/\n{2,}/)
    .map((p) => {
      const only = p.trim().match(/^https?:\/\/\S+$/);
      if (only) {
        return `<p style="margin:24px 0"><a href="${only[0]}" style="display:inline-block;background:#0b7a50;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:8px">${esc(button || 'Open link')}</a></p>`;
      }
      return `<p style="margin:0 0 16px">${linkify(p).replace(/\n/g, '<br>')}</p>`;
    })
    .join('');
  const contact = [org.address, org.phone, org.email].filter(Boolean).map(esc).join(' &nbsp;|&nbsp; ');
  return `<!doctype html><html lang="en-CA"><body style="margin:0;background:#f3f5f4;padding:24px 12px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#17211c">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;border:1px solid #dfe5e2">
<tr><td style="padding:24px 28px 0;font-size:18px;font-weight:700">${esc(org.name)}</td></tr>
<tr><td style="padding:20px 28px 12px;font-size:15px;line-height:1.55">${body}</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid #e8edea;font-size:12px;line-height:1.5;color:#5c6b64">${esc(org.name)}<br>${contact}${
    unsubscribe ? `<br><br>You get this because you are a customer of ${esc(org.name)}. <a href="${esc(unsubscribe)}" style="color:#5c6b64">Unsubscribe</a>` : ''
  }</td></tr></table></td></tr></table></body></html>`;
}

function toText(text, { org, unsubscribe }) {
  const foot = [org.name, org.address, org.phone, org.email].filter(Boolean).join('\n');
  return `${text}\n\n--\n${foot}${unsubscribe ? `\n\nUnsubscribe: ${unsubscribe}` : ''}\n`;
}

module.exports = { firstName, TAGS, CAMPAIGN_TAGS, assertTags, render, reminderText, toHtml, toText, invoiceUrl, unsubscribeUrl };
