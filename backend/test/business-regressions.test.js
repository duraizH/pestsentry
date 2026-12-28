'use strict';
// Bugs found in QA, each kept as a test. The mail server is faked in process.
const os = require('node:os');
const path = require('node:path');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123';
process.env.AI_PROVIDER = 'mock';
process.env.STORAGE_DRIVER = 'local';
process.env.LOCAL_UPLOAD_DIR = path.join(os.tmpdir(), `pestsentry-test-${process.pid}`);
process.env.MONGO_URI = 'mongodb://placeholder';
process.env.MAIL_DRIVER = 'log';
process.env.APP_URL = 'http://app.test';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');
const { load } = require('../src/config/env');
const mailer = require('../src/lib/mailer');

let mongo;
let app;
let db;
let token;
let outbox = [];
const M = {};
const day = (n = 0) => new Date(Date.now() - 5 * 3600000 + n * 86400000).toISOString().slice(0, 10);
const call = (method, url, body) => {
  const r = request(app)[method](`/api${url}`).set({ Authorization: `Bearer ${token}` });
  return body === undefined ? r : r.send(body);
};
const post = (u, b = {}) => call('post', u, b);
const customer = async (name, extra) => (await post('/customers', { name, email: `${name.toLowerCase()}@example.com`, ...extra })).body;
const draft = async (c, extra) => (await post('/invoices', {
  customerId: c.id, issueDate: day(), dueDate: day(14), taxes: [{ name: 'HST', rate: 13 }],
  items: [{ description: 'Service', quantity: 1, unitCents: 10000 }], ...extra,
})).body;
const deliverAll = () => require('../src/services/messaging/send').processQueue();
const makeDue = () => M.Message.updateMany({ status: 'queued' }, { $set: { nextAttemptAt: new Date(0) } });

before(async () => {
  mongo = await MongoMemoryServer.create();
  db = require('../src/lib/db');
  await db.connect(mongo.getUri());
  app = require('../src/app').createApp();
  for (const n of ['Customer', 'Invoice', 'Message', 'Campaign', 'Record', 'Counter']) M[n] = require(`../src/models/${n}`);
  await Promise.all(Object.values(M).map((m) => m.init()));
  const res = await request(app).post('/api/auth/register').send({ companyName: 'Acme Pest', name: 'Olivia Owner', email: 'owner@acme.test', password: 'correct-horse-battery' });
  token = res.body.accessToken;
  await call('patch', '/org', { address: '1 Bay St, Toronto' });
});
beforeEach(() => {
  outbox = [];
  mailer.send = async (m) => { outbox.push(m); return { simulated: false }; };
});
after(async () => {
  await db.disconnect();
  await mongo.stop();
});

test('unsubscribing covers every customer record with that email', async () => {
  const consent = { status: 'express' };
  const a = await customer('Dup', { consent });
  await post('/customers', { name: 'Dup Two', email: a.email, consent, allowDuplicate: true });
  await request(app).post(`/api/public/unsubscribe/${(await M.Customer.findById(a.id)).unsubToken}`);
  assert.equal((await post('/marketing/audience')).body.count, 0);

  await post(`/customers/${a.id}/archive`);
  const again = await post('/customers', { name: 'Dup Three', email: a.email, consent, allowDuplicate: true });
  assert.equal(again.body.marketingBlock, 'unsubscribed');
});

test('saving an old form does not put someone back on the list; a clear choice does', async () => {
  const c = await customer('Stale', { consent: { status: 'express' } });
  await request(app).post(`/api/public/unsubscribe/${(await M.Customer.findById(c.id)).unsubToken}`);
  const old = await call('put', `/customers/${c.id}`, { name: 'Stale', email: c.email, phone: '1', unsubscribed: false });
  assert.equal(old.body.marketingBlock, 'unsubscribed');
  const chosen = await call('put', `/customers/${c.id}`, { name: 'Stale', email: c.email, resubscribe: true });
  assert.equal(chosen.body.marketingBlock, null);
});

test('expired implied consent can be renewed with a new date', async () => {
  const c = await customer('Lapsed', { consent: { status: 'implied', at: '2020-01-01' } });
  assert.equal(c.marketingBlock, 'consent_expired');
  const r = await call('put', `/customers/${c.id}`, { name: 'Lapsed', email: c.email, consent: { status: 'implied', at: day(-5), source: 'Phone order' } });
  assert.equal(r.body.marketingBlock, null);
});

test('a database error after the mail server accepted a message does not send it twice', async () => {
  const c = await customer('Once');
  const save = M.Message.prototype.save;
  M.Message.prototype.save = function patched(...args) {
    if (this.status === 'sent') { M.Message.prototype.save = save; throw new Error('database blip'); }
    return save.apply(this, args);
  };
  const r = await post('/messages/send', { customerId: c.id, subject: 'Hi', body: 'Hi' });
  M.Message.prototype.save = save;
  assert.equal(r.status, 500);
  await makeDue();
  await deliverAll();
  assert.equal(outbox.length, 1);
});

test('a wrong mail password holds messages instead of failing them', async () => {
  const c = await customer('Held');
  mailer.send = async () => { throw Object.assign(new Error('bad login'), { code: 'EAUTH', responseCode: 535 }); };
  const r = await post('/messages/send', { customerId: c.id, subject: 'Hi', body: 'Hi' });
  assert.equal(r.body.status, 'queued');
  assert.equal(r.body.attempts, 0);
});

test('an invoice delivered on a retry shows as sent; a voided one is not emailed', async () => {
  const c = await customer('Retry');
  const { deliverNow } = require('../src/services/messaging/send');
  const queued = async () => {
    const inv = await draft(c);
    mailer.send = async () => { throw Object.assign(new Error('busy'), { responseCode: 451 }); };
    await post(`/invoices/${inv.id}/send`, { subject: 'Invoice', message: 'Hi' });
    mailer.send = async (m) => { outbox.push(m); return { simulated: false }; };
    return { inv, m: await M.Message.findOne({ invoiceId: inv.id }) };
  };
  const one = await queued();
  assert.equal((await call('get', `/invoices/${one.inv.id}`)).body.displayStatus, 'open');
  const two = await queued();
  await post(`/invoices/${two.inv.id}/void`, { reason: 'mistake' });
  await makeDue();
  await deliverNow(one.m._id);
  await deliverNow(two.m._id);
  assert.equal((await call('get', `/invoices/${one.inv.id}`)).body.displayStatus, 'sent');
  assert.equal((await M.Message.findById(two.m._id)).status, 'skipped');
  assert.equal(outbox.length, 1);
});

test('a queued reminder states the balance at the time it goes out', async () => {
  const c = await customer('Partial');
  const inv = await draft(c, { issueDate: day(-30), dueDate: day(-10) });
  await post(`/invoices/${inv.id}/issue`);
  const off = { enabled: false };
  await call('put', '/marketing/automations', { invoiceDueSoon: { ...off, days: 3 }, invoiceOverdue: { enabled: true, days: [3] }, followUp: { ...off, days: 2 }, serviceDue: { ...off, months: 6 } });
  const org = await require('../src/models/Organization').findOne();
  await require('../src/services/messaging/automations').runAutomations(org);
  await post(`/invoices/${inv.id}/payments`, { amountCents: 10000, method: 'cash', date: day() });
  const m = await M.Message.findOne({ invoiceId: inv.id, kind: 'reminder' });
  await makeDue();
  await require('../src/services/messaging/send').deliverNow(m._id);
  assert.match(outbox[0].text, /has \$13\.00 owing/);
  // Changing the day does not remind the same person again.
  org.automations.invoiceOverdue.days = [2];
  assert.equal(await require('../src/services/messaging/automations').runAutomations(org), 0);
});

test('one customer whose message is too long does not stop a campaign', async () => {
  await customer('Aaron', { contactName: 'A'.repeat(150), consent: { status: 'express' } });
  await customer('Zoe', { consent: { status: 'express' } });
  const c = await M.Campaign.create({ orgId: (await M.Customer.findOne()).orgId, name: 'Long', subject: 'Hi', body: '{{first_name}} '.repeat(600), status: 'scheduled', scheduledFor: new Date(0) });
  await require('../src/services/messaging/campaigns').processCampaigns();
  const list = await M.Message.find({ campaignId: c._id });
  assert.ok(list.some((m) => m.status === 'failed' && /too long/.test(m.error)));
  assert.ok(list.some((m) => m.to === 'zoe@example.com' && m.status === 'queued'));
});

test('drafts pick up later corrections to the customer and the tax number', async () => {
  const c = (await post('/customers', { name: 'Nomail' })).body;
  const inv = await draft(c);
  await call('put', `/customers/${c.id}`, { name: 'Renamed', email: 'found@example.com' });
  await call('patch', '/org/billing', { chargeTax: true, taxes: [{ name: 'HST', rate: 13, number: 'RT0001' }], termsDays: 14, invoicePrefix: 'INV', services: [] });
  const sent = await post(`/invoices/${inv.id}/send`, { subject: 'Invoice', message: 'Hi' });
  assert.equal(sent.status, 200, sent.text);
  assert.equal(sent.body.billTo.name, 'Renamed');
  assert.equal(sent.body.taxLines[0].number, 'RT0001');
  assert.equal(outbox[0].to, 'found@example.com');
});

test('clicking Issue three times at once uses one number', async () => {
  const c = await customer('Clicker');
  const inv = await draft(c);
  const rs = await Promise.all([1, 2, 3].map(() => post(`/invoices/${inv.id}/issue`)));
  const first = rs.find((r) => r.status === 200).body.number;
  assert.equal(rs.filter((r) => r.status === 200).length, 1);
  const next = await post(`/invoices/${(await draft(c)).id}/issue`);
  assert.equal(Number(next.body.number.slice(-5)), Number(first.slice(-5)) + 1);
});

test('importing twice at once does not duplicate customers', async () => {
  for (const n of ['Ann', 'Ben', 'Cy']) await post('/records', { customer: { name: `${n} Import` }, site: { street: `${n} St` } });
  const rs = await Promise.all([1, 2].map(() => post('/customers/import-records')));
  assert.equal(rs.reduce((n, r) => n + r.body.created, 0), 3);
});

test('counters: the first uses of a new key all count', async () => {
  const got = await Promise.all(Array.from({ length: 6 }, () => M.Counter.take('fresh', 5, new Date(Date.now() + 1e6))));
  assert.equal(got.filter(Boolean).length, 5);
});

test('void invoices add nothing to the export; bad dates and quantities are refused; records can be unlinked', async () => {
  const c = await customer('Misc');
  const inv = await draft(c);
  await post(`/invoices/${inv.id}/issue`);
  await post(`/invoices/${inv.id}/void`, { reason: 'mistake' });
  const csv = (await call('get', `/finance/export/invoices?from=${day(-1)}&to=${day(1)}`)).text;
  assert.match(csv, /Misc,void,0,0,,0,0,0,0/);

  const expense = (date) => post('/finance/expenses', { date, vendor: 'x', category: 'products', amountCents: 100 });
  assert.equal((await expense('2026-02-30')).status, 400);
  assert.equal((await expense('2026-01-01junk')).status, 400);
  assert.equal((await post('/invoices', { customerId: c.id, issueDate: day(), dueDate: day(), taxes: [], items: [{ description: 'x', quantity: 0.125, unitCents: 100 }] })).status, 400);

  const rec = (await post('/records', { customerId: c.id })).body;
  await call('patch', `/records/${rec.id}`, { customerId: null });
  assert.equal((await M.Record.findById(rec.id)).customerId, null);
});

test('mail settings are checked at start-up', () => {
  const base = { MONGO_URI: 'x', JWT_SECRET: 'x'.repeat(32), SMTP_URL: 'smtp://x', AI_PROVIDER: 'mock' };
  assert.equal(load({ ...base, MAIL_FROM: 'Pest <billing@x.com>' }).MAIL_FROM, 'billing@x.com');
  assert.throws(() => load({ ...base, MAIL_FROM: 'nonsense' }), /MAIL_FROM/);
  assert.throws(() => load({ ...base, MAIL_FROM: 'a@x.com', NODE_ENV: 'production' }), /APP_URL/);
});

test('an invoice from a record takes the customer chosen by hand', async () => {
  const c = await customer('Chosen');
  const rec = (await post('/records', {})).body;
  assert.equal((await call('get', `/invoices/new?record=${rec.id}&customer=${c.id}`)).body.customer.name, 'Chosen');
});

test('a campaign time in the past is refused, not sent at once', async () => {
  const c = (await post('/marketing/campaigns', { name: 'Late', subject: 'Hi', body: 'Hi' })).body;
  assert.equal((await post(`/marketing/campaigns/${c.id}/send`, { scheduledFor: '2020-01-01T10:00:00Z' })).status, 400);
  assert.equal((await M.Campaign.findById(c.id)).status, 'draft');
});

test('payment instructions can be removed from one invoice', async () => {
  await call('patch', '/org/billing', { chargeTax: true, taxes: [{ name: 'HST', rate: 13, number: 'RT0001' }], termsDays: 14, invoicePrefix: 'INV', paymentInstructions: 'e-Transfer', services: [] });
  const c = await customer('Cash');
  assert.equal((await post(`/invoices/${(await draft(c, { paymentInstructions: '' })).id}/issue`)).body.paymentInstructions, '');
  assert.equal((await post(`/invoices/${(await draft(c)).id}/issue`)).body.paymentInstructions, 'e-Transfer');
});

test('PDFs embed a wider font only when a name needs it', async () => {
  const { invoicePdf } = require('../src/services/billing/pdf');
  const pdf = async (name) => (await invoicePdf({ from: { name: 'Acme' }, billTo: { name }, items: [], taxLines: [], issueDate: new Date(), dueDate: new Date() })).toString('latin1');
  assert.match(await pdf('Łukasz Wójcik'), /DejaVu/);
  assert.doesNotMatch(await pdf('Émile'), /DejaVu/);
});

test('moving to another province switches the tax and keeps the CRA number', async () => {
  const r = await call('patch', '/org', { province: 'AB' });
  assert.deepEqual(r.body.org.billing.taxes.map((t) => [t.name, t.rate, t.number]), [['GST', 5, 'RT0001']]);
  assert.equal((await call('get', '/invoices/new')).body.taxes[0].rate, 5);
});
