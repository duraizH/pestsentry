'use strict';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-123';
process.env.MONGO_URI = 'mongodb://placeholder';
process.env.AI_PROVIDER = 'mock';
process.env.STORAGE_DRIVER = 'local';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');
const { migrate } = require('../scripts/migrate-v2');

let mongo;
let app;

before(async () => {
  mongo = await MongoMemoryServer.create();
  await require('../src/lib/db').connect(mongo.getUri());
  app = require('../src/app').createApp();
});
after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

test('v1 users and records migrate, old passwords keep working, photos become private paths', async () => {
  const db = mongoose.connection.db;
  const userId = new mongoose.Types.ObjectId();
  await db.collection('users').insertOne({
    _id: userId,
    name: 'Legacy Larry',
    email: 'larry@legacy.test',
    password: await bcrypt.hash('old-password-123', 4),
    role: 'exterminator',
    exterminatorInfo: { companyName: 'Larry Pest Co', licenseNumber: 'LIC-1' },
    contactInfo: { phone: '555' },
  });
  await db.collection('records').insertOne({
    structure: { serviceType: 'Restaurant', address: { street: '1 Main St', city: 'Ottawa', state: 'ON', postal: 'k1a0a1' } },
    extermination: {
      date: new Date('2025-05-01'),
      time: '10:00',
      pesticideUsed: { name: 'Old Spray', quantity: 2, unit: 'L' },
      targetPest: 'Ants',
      method: 'Spray',
      pictures: ['https://x.supabase.co/storage/v1/object/public/pest-sentry/records/a.jpg'],
    },
    exterminator: { name: 'Larry' },
    customer: { name: 'Cafe' },
    exterminatorId: userId,
    exterminationReport: 'Old AI text',
    createdAt: new Date('2025-05-01'),
  });

  await migrate(db, { log: () => {} });
  await migrate(db, { log: () => {} }); // idempotent

  assert.equal(await db.collection('organizations').countDocuments(), 1);
  const login = await request(app).post('/api/auth/login').send({ email: 'larry@legacy.test', password: 'old-password-123' });
  assert.equal(login.status, 200, login.text);
  assert.equal(login.body.user.role, 'owner');
  assert.equal(login.body.user.licenceNumber, 'LIC-1');
  assert.equal(login.body.org.name, 'Larry Pest Co');

  const list = await request(app).get('/api/records').set('Authorization', `Bearer ${login.body.accessToken}`);
  assert.equal(list.body.total, 1);
  const rec = await request(app).get(`/api/records/${list.body.items[0].id}`).set('Authorization', `Bearer ${login.body.accessToken}`);
  assert.equal(rec.status, 200, rec.text);
  assert.equal(rec.body.status, 'draft');
  assert.match(rec.body.jobNumber, /^PS-2025-000001$/);
  assert.equal(rec.body.photos[0].path, 'records/a.jpg');
  assert.deepEqual(rec.body.service.targetPests, ['Ants']);
  assert.equal(rec.body.applications[0].productName, 'Old Spray');
  assert.match(rec.body.notes, /Old AI text/);
  assert.equal(rec.body.legacy, undefined, 'legacy blob must not be sent to clients');
});
