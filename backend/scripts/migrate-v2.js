'use strict';
/* eslint-disable no-console */
// One-off migration from the v1 schema (single users, flat records, public
// photo URLs) to v2 (organizations, compliance records). Safe to re-run: it
// only touches documents that have not been migrated yet.
//
//   MONGO_URI=... JWT_SECRET=... node scripts/migrate-v2.js [--dry-run]
//
// Every v1 user becomes the owner of their own organization (their company
// name, or "<name>'s company"). Passwords keep working (same bcrypt hash).
// Migrated records stay drafts, because v1 never captured PCP numbers or
// licence numbers; the original document is kept in `legacy`.

const mongoose = require('mongoose');
const env = require('../src/config/env');

async function migrate(db, { dryRun: DRY = false, log = console.log } = {}) {
  const console = { log, warn: log };
  const users = db.collection('users');
  const orgs = db.collection('organizations');
  const records = db.collection('records');

  const v1Users = await users.find({ orgId: { $exists: false } }).toArray();
  console.log(`users to migrate: ${v1Users.length}`);
  const orgByUser = new Map();

  for (const u of v1Users) {
    const companyName = (u.exterminatorInfo && u.exterminatorInfo.companyName) || `${u.name}'s company`;
    const org = {
      name: companyName,
      province: 'ON',
      operatorLicenceNumber: '',
      email: u.email,
      plan: 'trial',
      planStatus: 'trialing',
      trialEndsAt: new Date(Date.now() + 30 * 86400000),
      settings: { aiEnabled: true, aiForTechnicians: true },
      jobCounter: 0,
      createdAt: u.createdAt || new Date(),
      updatedAt: new Date(),
    };
    let orgId = new mongoose.Types.ObjectId();
    if (!DRY) orgId = (await orgs.insertOne(org)).insertedId;
    orgByUser.set(u._id.toString(), orgId);

    if (!DRY) {
      await users.updateOne(
        { _id: u._id },
        {
          $set: {
            orgId,
            role: 'owner',
            active: true,
            passwordHash: u.password,
            licenceNumber: (u.exterminatorInfo && u.exterminatorInfo.licenceNumber) || (u.exterminatorInfo && u.exterminatorInfo.licenseNumber) || '',
            phone: (u.contactInfo && u.contactInfo.phone) || '',
            tokenVersion: 0,
            mustChangePassword: false,
          },
          $unset: { password: '', contactInfo: '', exterminatorInfo: '' },
        },
      );
    }
    console.log(`  ${u.email} -> org "${companyName}"`);
  }

  // Users migrated in an earlier run.
  for (const u of await users.find({ orgId: { $exists: true } }).toArray()) {
    if (!orgByUser.has(u._id.toString())) orgByUser.set(u._id.toString(), u.orgId);
  }

  const v1Records = await records.find({ exterminatorId: { $exists: true }, orgId: { $exists: false } }).toArray();
  console.log(`records to migrate: ${v1Records.length}`);
  let n = 0;
  for (const r of v1Records) {
    const orgId = orgByUser.get(String(r.exterminatorId));
    if (!orgId) {
      console.warn(`  skip ${r._id}: owner ${r.exterminatorId} not found`);
      continue;
    }
    let jobNumber = `PS-LEGACY-${String(++n).padStart(6, '0')}`;
    if (!DRY) {
      const o = await orgs.findOneAndUpdate({ _id: orgId }, { $inc: { jobCounter: 1 } }, { returnDocument: 'after' });
      const year = new Date(r.createdAt || Date.now()).getFullYear();
      jobNumber = `PS-${year}-${String(o.jobCounter).padStart(6, '0')}`;
    }
    const s = r.structure || {};
    const a = s.address || {};
    const e = r.extermination || {};
    const p = e.pesticideUsed || {};
    const lat = Number((e.coordinates && e.coordinates.latitude) || (a.coordinates && a.coordinates.lat));
    const lng = Number((e.coordinates && e.coordinates.longitude) || (a.coordinates && a.coordinates.lng));

    const v2 = {
      orgId,
      technicianId: r.exterminatorId,
      jobNumber,
      status: 'draft',
      serviceType: 'other',
      premisesDescription: s.serviceType || '',
      site: {
        street: a.street || '',
        city: a.city || '',
        province: /^[A-Z]{2}$/.test(a.state || '') ? a.state : 'ON',
        postal: (a.postal || '').toUpperCase(),
        ...(Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : {}),
      },
      customer: r.customer || {},
      service: {
        date: e.date,
        startTime: e.time,
        visitType: 'initial',
        targetPests: e.targetPest ? [e.targetPest] : [],
        activityLevel: 'low',
      },
      applications: p.name ? [{ productName: p.name, amount: p.quantity, unit: p.unit, method: e.method || '' }] : [],
      nonChemical: [],
      // v1 stored public URLs; keep only the object path so the bucket can be made private
      // and photos served through signed URLs. Unknown URL shapes are kept as-is.
      photos: (e.pictures || []).map((url) => ({
        path: String(url).split(`/storage/v1/object/public/${env.SUPABASE_BUCKET}/`)[1] || url,
        addedAt: r.createdAt || new Date(),
      })),
      notes: [r.notes, r.exterminationReport ? `Previous report:\n${r.exterminationReport}` : ''].filter(Boolean).join('\n\n').slice(0, 2000),
      applicator: { name: (r.exterminator && r.exterminator.name) || '', licenceNumber: '' },
      operator: { companyName: '', licenceNumber: '' },
      amendments: [],
      legacy: r,
    };
    if (!DRY) {
      await records.updateOne(
        { _id: r._id },
        { $set: v2, $unset: { structure: '', extermination: '', exterminator: '', exterminatorId: '', exterminationReport: '' } },
      );
    }
  }
  console.log(`${DRY ? '[dry run] ' : ''}done.`);
}

module.exports = { migrate };

if (require.main === module) {
  (async () => {
    await mongoose.connect(env.MONGO_URI);
    await migrate(mongoose.connection.db, { dryRun: process.argv.includes('--dry-run') });
    await mongoose.disconnect();
  })().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
