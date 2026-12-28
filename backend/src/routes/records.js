'use strict';
const router = require('express').Router();
const multer = require('multer');
const Organization = require('../models/Organization');
const Record = require('../models/Record');
const Customer = require('../models/Customer');
const { renewImplied } = require('../services/messaging/consent');
const Product = require('../models/Product');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const storage = require('../lib/storage');
const { badRequest, forbidden, notFound, HttpError } = require('../lib/errors');
const { requireAdmin } = require('../middleware/auth');
const { aiLimiter } = require('../middleware/rateLimits');
const validate = require('../middleware/validate');
const s = require('../schemas');
const { checkCompliance, retentionDate } = require('../services/compliance/check');
const { generateSummary } = require('../services/ai/summary');

const MAX_PHOTOS = 12;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 8, fields: 5, fieldSize: 400 * 1024 },
});

const isAdmin = (user) => user.role === 'owner' || user.role === 'admin';

/** Technicians see their own records; owners and admins see the whole company. */
function scope(req, extra = {}) {
  return { orgId: req.org._id, ...(isAdmin(req.user) ? {} : { technicianId: req.user._id }), ...extra };
}

/** Accept JSON bodies, or multipart with the record JSON in a `data` field. */
function parseRecordBody(req, _res, next) {
  if (req.is('multipart/form-data')) {
    try {
      req.body = JSON.parse((req.body && req.body.data) || '{}');
    } catch {
      throw badRequest('The "data" field must be valid JSON');
    }
  }
  next();
}

async function hydrateProducts(orgId, applications) {
  if (!applications) return applications;
  const ids = applications.map((a) => a.productId).filter(Boolean);
  const products = ids.length ? await Product.find({ orgId, _id: { $in: ids } }).lean() : [];
  const byId = new Map(products.map((p) => [p._id.toString(), p]));
  return applications.map((a) => {
    const p = a.productId && byId.get(a.productId);
    if (!p) return { ...a, productId: undefined };
    // Catalogue values win, so names and PCP numbers stay consistent.
    return {
      ...a,
      productName: p.name,
      pcpNumber: p.pcpNumber || a.pcpNumber,
      activeIngredient: p.activeIngredient || a.activeIngredient,
      unit: a.unit || p.defaultUnit,
    };
  });
}

async function assertCustomer(orgId, customerId) {
  if (customerId && !(await Customer.exists({ _id: customerId, orgId }))) throw badRequest('That customer does not exist');
}

function snapshots(technician, org) {
  return {
    applicator: { name: technician.name, licenceNumber: technician.licenceNumber || '' },
    operator: { companyName: org.name, licenceNumber: org.operatorLicenceNumber || '' },
  };
}

async function uploadPhotos(orgId, files = []) {
  const saved = [];
  for (const f of files) saved.push({ path: await storage.savePhoto(orgId, f), addedAt: new Date() });
  return saved;
}

async function toClient(record, { withAudit = false } = {}) {
  const obj = record.toObject({ virtuals: false });
  const urls = await storage.signedUrls(obj.photos.map((p) => p.path));
  obj.photos = obj.photos.map((p, i) => ({ ...p, url: urls[i] }));
  obj.id = obj._id.toString();
  if (obj.technicianId && obj.technicianId.name) {
    obj.technician = { id: obj.technicianId._id.toString(), name: obj.technicianId.name };
    obj.technicianId = obj.technician.id;
  }
  if (obj.narrative) delete obj.narrative.inputHash;
  obj.compliance = checkCompliance(obj);
  if (withAudit) {
    obj.audit = await AuditLog.find({ orgId: obj.orgId, entity: 'Record', entityId: obj._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .select('action actorName summary createdAt')
      .lean();
  }
  return obj;
}

function complianceError(compliance) {
  return new HttpError(422, 'This record is missing information required for your province', {
    missing: compliance.missing,
  });
}

async function complete(record, req) {
  const compliance = checkCompliance(record.toObject());
  if (!compliance.ok) throw complianceError(compliance);
  const technician = record.technicianId.equals(req.user._id) ? req.user : await User.findById(record.technicianId);
  Object.assign(record, snapshots(technician, req.org));
  record.status = 'completed';
  record.completedAt = new Date();
  record.retainUntil = retentionDate(record.completedAt, record.site.province);
}

// ---- list -----------------------------------------------------------------
router.get('/', validate(s.listRecords, 'query'), async (req, res) => {
  const { q, status, technician, page, limit } = req.validQuery;
  const filter = scope(req);
  if (status) filter.status = status;
  if (technician && isAdmin(req.user)) filter.technicianId = technician;
  if (q) {
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ jobNumber: re }, { 'customer.name': re }, { 'site.street': re }, { 'site.city': re }, { 'service.targetPests': re }];
  }
  const [items, total] = await Promise.all([
    Record.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select('jobNumber status serviceType site customer.name service.date service.targetPests service.activityLevel applications.productName followUp technicianId createdAt completedAt narrative.summary')
      .populate('technicianId', 'name')
      .lean(),
    Record.countDocuments(filter),
  ]);
  res.json({
    items: items.map((r) => ({
      ...r,
      id: r._id.toString(),
      technician: r.technicianId ? { id: r.technicianId._id.toString(), name: r.technicianId.name } : null,
      hasSummary: !!(r.narrative && r.narrative.summary),
      narrative: undefined,
    })),
    total,
    page,
    pages: Math.max(1, Math.ceil(total / limit)),
  });
});

// ---- create ---------------------------------------------------------------
router.post('/', upload.array('photos', 8), parseRecordBody, validate(s.recordBody), async (req, res) => {
  const b = req.body;
  if ((req.files || []).length > MAX_PHOTOS) throw badRequest(`At most ${MAX_PHOTOS} photos per record`);

  await assertCustomer(req.org._id, b.customerId);
  const record = new Record({
    orgId: req.org._id,
    customerId: b.customerId,
    technicianId: req.user._id,
    jobNumber: await Organization.nextJobNumber(req.org._id),
    serviceType: b.serviceType,
    premisesDescription: b.premisesDescription,
    site: { province: req.org.province, ...b.site },
    customer: b.customer,
    service: b.service,
    applications: await hydrateProducts(req.org._id, b.applications),
    nonChemical: b.nonChemical,
    customerPrecautions: b.customerPrecautions,
    followUp: b.followUp,
    notes: b.notes,
    ...snapshots(req.user, req.org),
  });
  if (b.signature && b.signature.image) record.signature = { ...b.signature, signedAt: new Date() };
  if (b.narrative) record.narrative = { ...b.narrative, editedByUser: true };

  if (b.complete) await complete(record, req); // validates before any upload happens
  else await record.validate();

  record.photos = await uploadPhotos(req.org._id, req.files);
  try {
    await record.save();
  } catch (err) {
    await storage.removeObjects(record.photos.map((p) => p.path));
    throw err;
  }
  if (b.complete) await renewImplied(req.org._id, record.customerId, record.service.date, 'Completed service');
  await AuditLog.record(req.user, b.complete ? 'record.completed' : 'record.created', {
    entity: 'Record',
    entityId: record._id,
    summary: record.jobNumber,
  });
  await record.populate('technicianId', 'name');
  res.status(201).json(await toClient(record));
});

// ---- read -----------------------------------------------------------------
router.get('/:id', async (req, res) => {
  const record = await Record.findOne(scope(req, { _id: req.params.id })).populate('technicianId', 'name');
  if (!record) throw notFound('Record not found');
  res.json(await toClient(record, { withAudit: true }));
});

// ---- update / amend ---------------------------------------------------------
const EDITABLE = ['customerId', 'serviceType', 'premisesDescription', 'site', 'customer', 'service', 'applications', 'nonChemical', 'customerPrecautions', 'followUp', 'notes', 'narrative'];

router.patch('/:id', upload.array('photos', 8), parseRecordBody, validate(s.recordBody), async (req, res) => {
  const record = await Record.findOne(scope(req, { _id: req.params.id }));
  if (!record) throw notFound('Record not found');
  if (record.status === 'void') throw forbidden('Voided records cannot be changed');

  const b = req.body;
  const locked = record.status === 'completed';
  if (locked && !b.amendmentReason) {
    throw badRequest('This record is completed. Give a reason for the amendment; it will be kept in the record history.');
  }
  if (locked && b.removePhotos && b.removePhotos.length) {
    throw forbidden('Photos on a completed record are part of the record and cannot be removed');
  }
  if (record.photos.length - (b.removePhotos || []).length + (req.files || []).length > MAX_PHOTOS) {
    throw badRequest(`At most ${MAX_PHOTOS} photos per record`);
  }

  await assertCustomer(req.org._id, b.customerId);
  if (b.applications) b.applications = await hydrateProducts(req.org._id, b.applications);

  const changed = [];
  for (const key of EDITABLE) {
    if (b[key] === undefined) continue;
    const plain = record.toObject()[key];
    const before = JSON.stringify(plain ?? null);
    // Sections are replaced whole (so a cleared field really clears). The
    // narrative is merged, keeping its generation metadata.
    const next = key === 'narrative' ? { ...(plain || {}), ...b[key], editedByUser: true } : b[key];
    record.set(key, next);
    if (JSON.stringify(record.toObject()[key] ?? null) !== before) changed.push(key);
  }
  if (b.signature && b.signature.image) {
    record.signature = { ...b.signature, signedAt: new Date() };
    changed.push('signature');
  }

  let removed = [];
  if (b.removePhotos && b.removePhotos.length) {
    const drop = new Set(b.removePhotos);
    removed = record.photos.filter((p) => drop.has(p.path)).map((p) => p.path);
    record.photos = record.photos.filter((p) => !drop.has(p.path));
    if (removed.length) changed.push('photos');
  }

  const wasDraft = record.status === 'draft';
  if (b.complete && wasDraft) await complete(record, req);
  else await record.validate();

  const added = await uploadPhotos(req.org._id, req.files);
  if (added.length) {
    record.photos.push(...added);
    changed.push('photos');
  }
  if (locked && changed.length) {
    record.amendments.push({ by: req.user._id, byName: req.user.name, reason: b.amendmentReason, fields: [...new Set(changed)] });
  }
  await record.save();
  await storage.removeObjects(removed);

  if (b.complete && wasDraft) await renewImplied(req.org._id, record.customerId, record.service.date, 'Completed service');
  const action = b.complete && wasDraft ? 'record.completed' : locked ? 'record.amended' : 'record.updated';
  await AuditLog.record(req.user, action, {
    entity: 'Record',
    entityId: record._id,
    summary: locked ? `${b.amendmentReason} (${[...new Set(changed)].join(', ')})` : record.jobNumber,
  });
  await record.populate('technicianId', 'name');
  res.json(await toClient(record, { withAudit: true }));
});

// ---- delete (drafts only) -----------------------------------------------------
router.delete('/:id', async (req, res) => {
  const record = await Record.findOne(scope(req, { _id: req.params.id }));
  if (!record) throw notFound('Record not found');
  if (record.status !== 'draft') {
    throw forbidden('Completed records are kept for the provincial retention period. An administrator can void it instead.');
  }
  await Record.deleteOne({ _id: record._id });
  await storage.removeObjects(record.photos.map((p) => p.path));
  await AuditLog.record(req.user, 'record.deleted', { entity: 'Record', entityId: record._id, summary: record.jobNumber });
  res.status(204).end();
});

// ---- void (admins) ------------------------------------------------------------
router.post('/:id/void', requireAdmin, validate(s.voidRecord), async (req, res) => {
  const record = await Record.findOne({ orgId: req.org._id, _id: req.params.id });
  if (!record) throw notFound('Record not found');
  if (record.status === 'void') throw badRequest('Already voided');
  record.status = 'void';
  record.voided = { at: new Date(), by: req.user._id, reason: req.body.reason };
  await record.save();
  await AuditLog.record(req.user, 'record.voided', { entity: 'Record', entityId: record._id, summary: req.body.reason });
  await record.populate('technicianId', 'name');
  res.json(await toClient(record, { withAudit: true }));
});

// ---- AI summary -----------------------------------------------------------------
router.post('/:id/summary', aiLimiter, validate(s.summarize), async (req, res) => {
  const record = await Record.findOne(scope(req, { _id: req.params.id }));
  if (!record) throw notFound('Record not found');
  const result = await generateSummary({ org: req.org, user: req.user, record, regenerate: !!req.body.regenerate });
  const n = result.narrative.toObject ? result.narrative.toObject() : { ...result.narrative };
  delete n.inputHash;
  res.json({ narrative: n, cached: result.cached });
});

module.exports = router;
