'use strict';
// Customers, invoicing, finance, messages and marketing, end to end. Mail uses
// the `log` driver, so nothing is ever delivered.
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

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');
const { computeTotals } = require('../src/lib/money');
const { addMonths } = require('../src/lib/dates');
const { toCsv } = require('../src/lib/csv');
const { toHtml } = require('../src/services/messaging/template');

let mongo;
let app;
let db;
let worker;
let owner;
let tech;
let rival;
let jane;
const M = {};
const day = (n = 0) => new Date(Date.now() - 5 * 3600000 + n * 86400000).toISOString().slice(0, 10); // Toronto-ish

const as = (who) => {
  const h = { Authorization: `Bearer ${who.token}` };
  const r = request(app);
  return {
    get: (u) => r.get(`/api${u}`).set(h),
    post: (u, b = {}) => r.post(`/api${u}`).set(h).send(b),
    put: (u, b) => r.put(`/api${u}`).set(h).send(b),
    patch: (u, b) => r.patch(`/api${u}`).set(h).send(b),
    del: (u) => r.delete(`/api${u}`).set(h),
  };
};
const register = async (companyName, email) => {
  const res = await request(app).post('/api/auth/register').send({ companyName, name: 'Olivia Owner', email, password: 'correct-horse-battery', operatorLicenceNumber: 'OP-1' });
  return { token: res.body.accessToken };
};
const invoiceBody = (extra = {}) => ({
  customerId: jane.id, issueDate: day(), dueDate: day(14), province: 'ON',
  items: [{ description: 'Cockroach treatment', quantity: 1, unitCents: 20000, taxable: true }],
  taxes: [{ name: 'HST', rate: 13, number: '123456789 RT0001' }], ...extra,
});
const newOpenInvoice = async (extra) => {
  const { body } = await as(owner).post('/invoices', invoiceBody(extra));
  return (await as(owner).post(`/invoices/${body.id}/issue`)).body;
};

before(async () => {
  mongo = await MongoMemoryServer.create();
  db = require('../src/lib/db');
  await db.connect(mongo.getUri());
  app = require('../src/app').createApp();
  worker = require('../src/services/worker');
  for (const n of ['Customer', 'Invoice', 'Message', 'Organization', 'Record', 'Campaign']) M[n] = require(`../src/models/${n}`);

  owner = await register('Acme Pest', 'owner@acme.test');
  rival = await register('Rival Pest', 'rex@rival.test');
  const t = await as(owner).post('/team', { name: 'Tom Tech', email: 'tom@acme.test', licenceNumber: 'EX-1' });
  const login = await request(app).post('/api/auth/login').send({ email: 'tom@acme.test', password: t.body.tempPassword });
  tech = { token: login.body.accessToken };
});
after(async () => {
  await db.disconnect();
  await mongo.stop();
});

test('totals: rounding, discount before tax, non-taxable lines, QST', () => {
  const t = computeTotals({
    items: [{ quantity: 1.5, unitCents: 9999, taxable: true }, { quantity: 1, unitCents: 5000, taxable: false }],
    discount: { type: 'percent', value: 10 }, taxes: [{ name: 'GST', rate: 5 }, { name: 'QST', rate: 9.975 }],
  });
  assert.equal(t.subtotalCents, 19999); // 14998.5 rounds to 14999
  assert.equal(t.discountCents, 2000);
  assert.deepEqual(t.taxLines.map((x) => x.cents), [675, 1347]); // on 13499
  assert.equal(t.totalCents, 19999 - 2000 + 675 + 1347);
  assert.equal(computeTotals({ items: [{ quantity: 1, unitCents: 500 }], discount: { type: 'amount', value: 9999 } }).totalCents, 0);
});

test('helpers: month ends clamp, CSV formulas are neutralised, email HTML is escaped', () => {
  assert.equal(addMonths('2026-08-31T00:00:00Z', -6).toISOString().slice(0, 10), '2026-02-28');
  assert.match(toCsv(['a'], [['=HYPERLINK("x")']]), /"'=HYPERLINK/);
  const html = toHtml('<img src=x onerror=alert(1)>', { org: { name: '<b>Co</b>' } });
  assert.ok(!html.includes('<img') && !html.includes('<b>Co'));
});

test('customers: create, duplicate email warning, tenant isolation, technician limits', async () => {
  const res = await as(owner).post('/customers', { name: 'Jane Doe', email: 'Jane@Example.com', phone: '416-555-0100', billing: { street: '1 King St', city: 'Toronto', province: 'ON' }, sites: [{ street: '1 King St', city: 'Toronto', province: 'ON' }] });
  assert.equal(res.status, 201, res.text);
  assert.equal(res.body.email, 'jane@example.com');
  assert.equal(res.body.unsubToken, undefined);
  jane = res.body;

  const dup = await as(owner).post('/customers', { name: 'Janet', email: 'jane@example.com' });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.details.existingId, jane.id);

  assert.equal((await as(rival).get(`/customers/${jane.id}`)).status, 404);
  assert.equal((await as(rival).post('/invoices', invoiceBody())).status, 400);
  for (const u of ['/customers', `/customers/${jane.id}`, '/invoices', `/finance/summary?from=${day()}&to=${day()}`, '/messages', '/marketing']) {
    assert.equal((await as(tech).get(u)).status, 403, u);
  }
  const look = await as(tech).get('/customers/lookup?q=jan');
  assert.equal(look.body.items.length, 1);
  assert.equal(look.body.items[0].consent, undefined);
  assert.equal((await as(tech).get('/customers/lookup?q=j')).body.items.length, 0);
});

test('service records become customers, without duplicates', async () => {
  const rec = (name, street, email) => as(tech).post('/records', { site: { street, city: 'Toronto', province: 'ON' }, customer: { name, email }, service: { date: '2026-12-01', startTime: '09:00', targetPests: ['Ants'] } });
  await rec('Sam Lee', '5 Elm St');
  await rec('sam lee', '5 Elm St');
  await rec('Sam Lee', '99 Other Rd'); // same name, nothing else in common: a different person
  await rec('J. Doe', '7 Oak Ave', 'jane@example.com');
  const list = await as(owner).get('/customers');
  assert.equal(list.body.unlinkedRecords, 4);
  const imp = await as(owner).post('/customers/import-records');
  assert.deepEqual(imp.body, { created: 2, linked: 4 });
  const j = await as(owner).get(`/customers/${jane.id}`);
  assert.equal(j.body.records.length, 1);
  assert.equal(j.body.sites.length, 2);
});

test('another company\'s customer cannot be attached to a record', async () => {
  const res = await as(rival).post('/records', { customerId: jane.id });
  assert.equal(res.status, 400);
});

test('invoice: draft, send, view, pay, locked against edits', async () => {
  const draft = await as(owner).post('/invoices', invoiceBody());
  assert.equal(draft.status, 201, draft.text);
  assert.equal(draft.body.totalCents, 22600);
  assert.equal(draft.body.number, undefined);
  const id = draft.body.id;
  const pub = draft.body.url.split('/').pop();
  assert.equal((await request(app).get(`/api/public/invoices/${pub}`)).status, 404, 'drafts are not public');

  const sent = await as(owner).post(`/invoices/${id}/send`, { subject: 'Invoice from Acme Pest', message: 'Hello' });
  assert.equal(sent.status, 200, sent.text);
  assert.equal(sent.body.number, 'INV-00001');
  assert.equal(sent.body.delivery.status, 'simulated');
  assert.equal(sent.body.displayStatus, 'sent');
  assert.equal(sent.body.messages[0].subject, 'Invoice INV-00001 from Acme Pest');

  const page = await request(app).get(`/api/public/invoices/${pub}`);
  assert.equal(page.status, 200);
  assert.equal(page.body.balanceCents, 22600);
  for (const k of ['orgId', 'customerId', 'token', '_id']) assert.equal(page.body[k], undefined);
  await request(app).post(`/api/public/invoices/${pub}/viewed`);
  assert.equal((await as(owner).get(`/invoices/${id}`)).body.displayStatus, 'viewed');

  const pdf = await request(app).get(`/api/public/invoices/${pub}/pdf`).buffer().parse((r, cb) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))); });
  assert.equal(pdf.body.subarray(0, 4).toString(), '%PDF');

  assert.equal((await as(owner).put(`/invoices/${id}`, invoiceBody())).status, 403);
  assert.equal((await as(owner).del(`/invoices/${id}`)).status, 403);

  const pay = (amountCents, extra) => as(owner).post(`/invoices/${id}/payments`, { amountCents, method: 'etransfer', date: day(), ...extra });
  assert.equal((await pay(99999)).status, 400, 'overpayment refused');
  const part = await pay(10000);
  assert.equal(part.body.displayStatus, 'partial');
  assert.equal((await as(owner).post(`/invoices/${id}/void`, { reason: 'mistake' })).status, 400);
  const rest = await pay(12600, { sendReceipt: true });
  assert.equal(rest.body.status, 'paid');
  assert.equal(rest.body.receipt, 'simulated');
  const undo = await as(owner).del(`/invoices/${id}/payments/${rest.body.payments[1]._id}`);
  assert.equal(undo.body.balanceCents, 12600);
  assert.equal(undo.body.status, 'open');
});

test('two payments at the same moment cannot both be taken', async () => {
  const inv = await newOpenInvoice();
  const body = { amountCents: inv.totalCents, method: 'cash', date: day() };
  const results = await Promise.all([1, 2, 3].map(() => as(owner).post(`/invoices/${inv.id}/payments`, body)));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal((await M.Invoice.findById(inv.id)).paidCents, inv.totalCents);
});

test('new invoices pick up province taxes and payment terms', async () => {
  const c = await as(owner).post('/customers', { name: 'Halifax Diner', type: 'commercial', paymentTermsDays: 30, sites: [{ street: '1 Water St', city: 'Halifax', province: 'NS' }] });
  const { body } = await as(owner).get(`/invoices/new?customer=${c.body.id}`);
  assert.deepEqual(body.taxes.map((t) => [t.name, t.rate]), [['HST', 14]]);
  assert.equal((new Date(body.dueDate) - new Date(body.issueDate)) / 86400000, 30);
});

test('finance adds up and exports', async () => {
  const e = await as(owner).post('/finance/expenses', { date: day(), vendor: 'Gardex', category: 'products', amountCents: 11300, taxCents: 1300 });
  assert.equal(e.status, 201, e.text);
  const { body } = await as(owner).get(`/finance/summary?from=${day(-1)}&to=${day(1)}`);
  assert.equal(body.invoiced, 45200);
  assert.equal(body.collected, 32600);
  assert.equal(body.expenses, 11300);
  assert.equal(body.net, 21300);
  assert.equal(body.outstanding, 12600);
  assert.deepEqual(body.tax, { collected: [{ name: 'HST', cents: 5200 }], paid: 1300 });
  const csv = await as(owner).get(`/finance/export/payments?from=${day(-1)}&to=${day(1)}`);
  assert.match(csv.text, /INV-00001,Jane Doe,etransfer,,100/);
  assert.equal((await as(owner).get(`/finance/export/constructor?from=${day()}&to=${day()}`)).status, 400);
});

test('overdue reminders: latest step only, once, and never after payment', async () => {
  const inv = await newOpenInvoice({ issueDate: day(-60), dueDate: day(-46) });
  const auto = { invoiceDueSoon: { enabled: false, days: 3 }, invoiceOverdue: { enabled: true, days: [3, 10, 21] }, followUp: { enabled: false, days: 2 }, serviceDue: { enabled: false, months: 6 } };
  assert.equal((await as(owner).put('/marketing/automations', auto)).status, 200);
  const preview = await as(owner).get('/marketing/automations/preview');
  assert.equal(preview.body.items.length, 1);
  assert.match(preview.body.items[0].body, /\$226\.00 owing/);
  assert.equal((await as(owner).post('/marketing/automations/run')).body.queued, 1);
  assert.equal((await as(owner).post('/marketing/automations/run')).body.queued, 0);
  await worker.tick();
  const m = await M.Message.findOne({ dedupeKey: `overdue:${inv.id}:21` });
  assert.ok(['simulated', 'queued', 'sending'].includes(m.status));

  const noon = new Date(`${day()}T17:00:00Z`);
  const other = await newOpenInvoice({ issueDate: day(-10), dueDate: day(-5) });
  await worker.automationsTick(new Date(`${day()}T04:00:00Z`));
  assert.equal(await M.Message.countDocuments({ invoiceId: other.id }), 0, 'nothing at night');
  await worker.automationsTick(noon);
  assert.equal(await M.Message.countDocuments({ invoiceId: other.id }), 1);
  await as(owner).post(`/invoices/${other.id}/payments`, { amountCents: other.totalCents, method: 'cash', date: day() });
  await worker.tick();
  assert.equal((await M.Message.findOne({ invoiceId: other.id, kind: 'reminder' })).status, 'skipped');
});

test('campaigns respect consent, unsubscribes and the mailing address rule', async () => {
  const mk = (name, extra) => as(owner).post('/customers', { name, email: `${name.toLowerCase()}@example.com`, ...extra });
  await mk('Express', { consent: { status: 'express' } });
  await mk('Stale', { consent: { status: 'implied', at: '2020-01-01' } });
  await mk('Silent');
  const leaver = (await mk('Leaver', { consent: { status: 'express' } })).body;

  const bad = await as(owner).post('/marketing/campaigns', { name: 'x', subject: 'Hi {{password}}', body: 'x' });
  assert.equal(bad.status, 400);
  const c = await as(owner).post('/marketing/campaigns', { name: 'Spring', subject: 'Hi {{first_name}}', body: 'Ants are back, {{customer_name}}.' });
  assert.equal(c.status, 201, c.text);
  const aud = await as(owner).post('/marketing/audience', {});
  assert.ok(aud.body.sample.includes('Express') && !aud.body.sample.includes('Stale') && !aud.body.sample.includes('Silent'));

  assert.equal((await as(owner).post(`/marketing/campaigns/${c.body.id}/send`)).status, 400, 'no mailing address');
  await as(owner).patch('/org', { address: '1 Bay St, Toronto' });

  const token = (await M.Customer.findById(leaver.id)).unsubToken;
  const look = await request(app).get(`/api/public/unsubscribe/${token}`);
  assert.equal(look.body.unsubscribed, false);
  assert.equal(look.body.email, 'l•••@example.com');
  await request(app).post(`/api/public/unsubscribe/${token}`).type('form').send('List-Unsubscribe=One-Click');

  const sent = await as(owner).post(`/marketing/campaigns/${c.body.id}/send`);
  assert.equal(sent.status, 200, sent.text);
  assert.equal((await as(owner).post(`/marketing/campaigns/${c.body.id}/send`)).status, 400, 'only once');
  for (let i = 0; i < 50 && (await M.Campaign.findById(c.body.id)).status !== 'sent'; i++) { await worker.tick(); await new Promise((r) => setTimeout(r, 40)); }
  const msgs = await M.Message.find({ campaignId: c.body.id });
  assert.ok(msgs.some((m) => m.subject === 'Hi Express' || m.to === 'express@example.com'));
  assert.ok(!msgs.some((m) => ['leaver@example.com', 'stale@example.com', 'silent@example.com'].includes(m.to)));
  assert.equal((await M.Campaign.findById(c.body.id)).status, 'sent');
});

test('messages: send, log a call, find it on the customer', async () => {
  const m = await as(owner).post('/messages/send', { customerId: jane.id, subject: 'Hello\r\nBcc: x@evil.test', body: 'Hi' });
  assert.equal(m.body.status, 'simulated');
  assert.ok(!/[\r\n]/.test(m.body.subject));
  await as(owner).post('/messages/log', { customerId: jane.id, channel: 'call', direction: 'inbound', body: 'Asked about ants' });
  const j = await as(owner).get(`/customers/${jane.id}`);
  assert.equal(j.body.messages[0].body, 'Asked about ants');
  assert.equal((await as(rival).get('/messages')).body.total, 0);
  assert.equal((await as(owner).post(`/customers/${jane.id}/statement`)).status, 200);
});
