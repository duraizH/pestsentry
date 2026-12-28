'use strict';
const env = require('../../config/env');
const logger = require('../../lib/logger');
const mailer = require('../../lib/mailer');
const Counter = require('../../models/Counter');
const Customer = require('../../models/Customer');
const Invoice = require('../../models/Invoice');
const Message = require('../../models/Message');
const Organization = require('../../models/Organization');
const Record = require('../../models/Record');
const { DAY, today } = require('../../lib/dates');
const { badRequest } = require('../../lib/errors');
const { invoicePdf } = require('../billing/pdf');
const { marketingBlock, optedOut } = require('./consent');
const { reminderText, toHtml, toText, unsubscribeUrl } = require('./template');

const MAX_ATTEMPTS = 4;
const isMarketing = (kind) => kind === 'campaign' || kind === 'marketing';

function assertCanSend(org, kind) {
  if (!mailer.usable) throw badRequest('Email is not connected yet. Ask your administrator to set SMTP_URL and MAIL_FROM on the server.');
  // CASL: commercial email must carry the sender's mailing address.
  if (isMarketing(kind) && !org.address) throw badRequest('Add your company mailing address in Settings first. Canadian law requires it on marketing email.');
}

/** Add an email to the queue. Returns null when the dedupe key was already used. */
async function queueEmail({ org, user, ...m }) {
  try {
    return await Message.create({
      ...m,
      orgId: org._id,
      channel: 'email',
      direction: 'outbound',
      status: 'queued',
      subject: String(m.subject || '').replace(/[\r\n]+/g, ' ').slice(0, 200),
      nextAttemptAt: new Date(),
      by: user && user._id,
      byName: user ? user.name : 'Automatic',
    });
  } catch (err) {
    if (err.code === 11000) return null;
    throw err;
  }
}

/** Claim a queued message so that only one process can deliver it. */
const claim = (filter) =>
  Message.findOneAndUpdate(
    { status: 'queued', nextAttemptAt: { $lte: new Date() }, ...filter },
    { $set: { status: 'sending', lockedAt: new Date() }, $inc: { attempts: 1 } },
    { new: true, sort: { nextAttemptAt: 1 } },
  );

async function finish(message, set) {
  Object.assign(message, set);
  await message.save();
  return message;
}

/** Why a queued email no longer makes sense, or null. Things may have changed since it was queued. */
async function outdated(message, { org, customer, invoice }) {
  if (isMarketing(message.kind)) {
    const block = customer ? marketingBlock(customer) : 'no_customer';
    if (block) return block;
    if (await optedOut(org._id, message.to)) return 'unsubscribed';
  }
  if (message.kind === 'invoice' && (!invoice || invoice.status === 'void')) return 'The invoice was voided';
  if (message.kind === 'reminder' && message.invoiceId && invoice?.status !== 'open') return 'Invoice is no longer open';
  if (message.rule === 'followUp') {
    const r = await Record.findById(message.recordId).select('status followUp').lean();
    const date = r?.followUp?.date;
    const same = date && message.dedupeKey.endsWith(date.toISOString().slice(0, 10));
    if (r?.status !== 'completed' || !r.followUp.required || !same || date < today(org)) return 'The follow-up visit was changed or cancelled';
  }
  return null;
}

/** Marketing may use most of the daily limit, never all of it: invoices must still go out. */
async function takeQuota(org, marketing) {
  const key = `mail:${org._id}:${new Date().toISOString().slice(0, 10)}`;
  const keys = marketing ? [[`${key}:marketing`, Math.max(1, Math.floor(env.MAIL_ORG_DAILY_LIMIT * 0.8))], [key, env.MAIL_ORG_DAILY_LIMIT]] : [[key, env.MAIL_ORG_DAILY_LIMIT]];
  const taken = [];
  const giveBack = () => Promise.all(taken.map((k) => Counter.giveBack(k)));
  for (const [k, limit] of keys) {
    if (!(await Counter.take(k, limit, new Date(Date.now() + 2 * DAY)))) {
      await giveBack();
      return null;
    }
    taken.push(k);
  }
  return { giveBack };
}

// Trouble with our own mail server or account, as opposed to one recipient's address.
const isServerFault = (err) =>
  ['EAUTH', 'ENOAUTH', 'EOAUTH2', 'ECONNECTION', 'ECONNREFUSED', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ETLS', 'EPROTOCOL'].includes(err.code) || err.command === 'MAIL FROM';
let pausedUntil = 0;

async function deliver(message) {
  const [org, customer, invoice] = await Promise.all([
    Organization.findById(message.orgId),
    message.customerId ? Customer.findById(message.customerId) : null,
    message.invoiceId ? Invoice.findById(message.invoiceId) : null,
  ]);
  if (!org) return finish(message, { status: 'skipped', error: 'Company no longer exists' });
  if (!mailer.usable) return finish(message, { status: 'failed', error: 'Email is not connected on this server' });

  const marketing = isMarketing(message.kind);
  const reason = await outdated(message, { org, customer, invoice });
  if (reason) return finish(message, { status: 'skipped', error: reason });
  if (marketing && !org.address) return finish(message, { status: 'failed', error: 'Add your company mailing address in Settings, then try again' });
  // The balance may have changed since this was queued.
  if (message.rule && invoice) Object.assign(message, reminderText(message.rule, { org, customer, invoice }));

  const quota = await takeQuota(org, marketing);
  if (!quota) {
    message.attempts -= 1;
    return finish(message, { status: 'queued', nextAttemptAt: new Date(Date.now() + 3600000), error: 'Daily email limit reached; will retry' });
  }

  let result;
  try {
    const unsubscribe = marketing ? unsubscribeUrl(customer) : null;
    const button = invoice ? 'View invoice' : undefined;
    result = await mailer.send({
      from: { name: org.name, address: env.MAIL_FROM },
      ...(org.email && { replyTo: { name: org.name, address: org.email } }),
      to: message.to,
      subject: message.subject,
      text: toText(message.body, { org, unsubscribe }),
      html: toHtml(message.body, { org, button, unsubscribe }),
      messageId: `<${message._id}@${env.MAIL_FROM.split('@')[1] || 'pestsentry'}>`,
      ...(unsubscribe && {
        headers: {
          'List-Unsubscribe': `<${env.APP_URL}/api/public/unsubscribe/${customer.unsubToken}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      }),
      ...(invoice && message.kind !== 'statement' && {
        attachments: [{ filename: `${invoice.number}.pdf`, content: await invoicePdf(invoice), contentType: 'application/pdf' }],
      }),
    });
  } catch (err) {
    await quota.giveBack();
    logger.warn({ code: err.code, responseCode: err.responseCode, messageId: String(message._id) }, 'email delivery failed');
    const error = String(err.response || err.message).slice(0, 400);
    if (isServerFault(err)) {
      // Everyone's mail is affected, so nobody's message is used up: hold the queue and try again for three days.
      pausedUntil = Date.now() + 5 * 60000;
      message.attempts -= 1;
      return finish(message, {
        status: Date.now() - message.createdAt > 3 * DAY ? 'failed' : 'queued',
        nextAttemptAt: new Date(pausedUntil), error: `Problem with the mail server, will retry: ${error}`,
      });
    }
    const permanent = (err.responseCode >= 500 && err.responseCode < 600) || message.attempts >= MAX_ATTEMPTS;
    return finish(message, {
      status: permanent ? 'failed' : 'queued',
      nextAttemptAt: new Date(Date.now() + 60000 * 5 ** message.attempts), // 5 min, 25 min, 2 h
      error,
    });
  }
  // Outside the try: once the mail server has accepted it, a database error must not lead to a second copy.
  await finish(message, { status: result.simulated ? 'simulated' : 'sent', sentAt: new Date(), error: undefined });
  if (message.kind === 'invoice') await Invoice.updateOne({ _id: message.invoiceId }, { $set: { sentAt: message.sentAt } });
  return message;
}

/** Queue one email and try it straight away, so the person clicking Send sees the result. */
async function sendNow(args) {
  assertCanSend(args.org, args.kind);
  const message = await queueEmail(args);
  if (!message) return null;
  return (await deliverNow(message._id)) || message;
}

/** Deliver one queued message, unless another process has it. */
async function deliverNow(id) {
  const mine = await claim({ _id: id });
  return mine && deliver(mine);
}

/** Deliver whatever is waiting. Safe to run from several instances at once. */
async function processQueue(max = 50, stop = () => false) {
  // A crash mid-send leaves "sending" behind. It may have gone out, so it is flagged rather than sent twice.
  await Message.updateMany(
    { status: 'sending', lockedAt: { $lt: new Date(Date.now() - 10 * 60000) } },
    { $set: { status: 'failed', error: 'Interrupted while sending. It may have been delivered; check before resending.' } },
  );
  let n = 0;
  while (n < max && !stop() && Date.now() >= pausedUntil) {
    const message = await claim({});
    if (!message) break;
    await deliver(message);
    n += 1;
  }
  return n;
}

module.exports = { assertCanSend, queueEmail, sendNow, deliverNow, processQueue };
