'use strict';
const { z } = require('zod');
const { PROVINCE_CODES } = require('../config/provinces');

// Empty strings and nulls from HTML forms mean "not provided".
const blank = (v) => (v === '' || v === null ? undefined : v);
const opt = (schema) => z.preprocess(blank, schema.optional());
const text = (max) => z.string().trim().max(max);
const optText = (max) => opt(text(max));

const email = z.string().trim().toLowerCase().email('Enter a valid email').max(200);
const password = z.string().min(10, 'Use at least 10 characters').max(200);
const province = z.enum(PROVINCE_CODES);
const time = opt(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM'));

// ---- auth -----------------------------------------------------------------
const register = z.object({
  companyName: text(160).min(2, 'Company name is required'),
  province: province.default('ON'),
  operatorLicenceNumber: optText(60),
  name: text(120).min(2, 'Your name is required'),
  email,
  password,
});

const login = z.object({ email, password: z.string().min(1).max(200), remember: z.boolean().optional() });

const changePassword = z.object({ currentPassword: z.string().min(1).max(200), newPassword: password });

const updateProfile = z.object({ name: opt(text(120).min(2)), phone: optText(40), licenceNumber: optText(60) });

// ---- organization -----------------------------------------------------------
const updateOrg = z.object({
  name: opt(text(160).min(2)),
  province: opt(province),
  operatorLicenceNumber: optText(60),
  phone: optText(40),
  email: opt(email),
  address: optText(300),
  settings: z.object({ aiEnabled: z.boolean().optional(), aiForTechnicians: z.boolean().optional() }).optional(),
});

// ---- team -----------------------------------------------------------------
const role = z.enum(['admin', 'technician']);
const createMember = z.object({
  name: text(120).min(2),
  email,
  role: role.default('technician'),
  phone: optText(40),
  licenceNumber: optText(60),
});
const updateMember = z.object({
  role: opt(role),
  active: z.boolean().optional(),
  phone: optText(40),
  licenceNumber: optText(60),
  aiDailyLimit: z.preprocess((v) => (v === '' ? null : v), z.number().int().min(0).max(500).nullable().optional()),
});

// ---- products ---------------------------------------------------------------
const product = z.object({
  name: text(160).min(1, 'Product name is required'),
  pcpNumber: opt(z.string().trim().regex(/^\d{3,6}$/, 'PCP numbers are 3 to 6 digits')),
  activeIngredient: optText(200),
  formulation: optText(80),
  defaultUnit: optText(20),
  notes: optText(1000),
  archived: z.boolean().optional(),
});

// ---- records --------------------------------------------------------------
const application = z.object({
  productId: opt(z.string().regex(/^[a-f\d]{24}$/i)),
  productName: optText(160),
  pcpNumber: optText(20),
  activeIngredient: optText(200),
  amount: opt(z.coerce.number().min(0).max(1e6)),
  unit: optText(20),
  concentration: optText(60),
  method: optText(120),
  locations: optText(600),
  areaTreated: optText(60),
});

const id = z.string().regex(/^[a-f\d]{24}$/i, 'Malformed id');

const recordBody = z.object({
  customerId: z.preprocess((v) => (v === '' ? null : v), id.nullish()), // blank unlinks the customer
  serviceType: opt(z.enum(['residential', 'commercial', 'multi_unit', 'food_service', 'industrial', 'institutional', 'other'])),
  premisesDescription: optText(300),
  site: z
    .object({
      street: optText(200),
      unit: optText(40),
      city: optText(100),
      province: opt(province),
      postal: opt(z.string().trim().toUpperCase().max(12)),
      lat: opt(z.coerce.number().min(-90).max(90)),
      lng: opt(z.coerce.number().min(-180).max(180)),
    })
    .optional(),
  customer: z.object({ name: optText(160), phone: optText(40), email: opt(email) }).optional(),
  service: z
    .object({
      date: opt(z.coerce.date()),
      startTime: time,
      endTime: time,
      visitType: opt(z.enum(['initial', 'follow_up', 'routine', 'emergency', 'inspection'])),
      targetPests: z.array(text(80)).max(12).optional(),
      activityLevel: opt(z.enum(['none', 'low', 'moderate', 'heavy'])),
      observations: optText(2000),
      conduciveConditions: optText(1000),
    })
    .optional(),
  applications: z.array(application).max(15).optional(),
  nonChemical: z.array(text(120)).max(15).optional(),
  customerPrecautions: z.object({ reentryInterval: optText(120), instructions: optText(1000) }).optional(),
  followUp: z.object({ required: z.boolean().optional(), date: opt(z.coerce.date()), notes: optText(500) }).optional(),
  notes: optText(2000),
  signature: z
    .object({
      name: optText(160),
      image: opt(z.string().max(300000).regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, 'Signature must be a PNG')),
    })
    .optional(),
  narrative: z
    .object({
      summary: optText(1500),
      findings: z.array(text(300)).max(6).optional(),
      recommendations: z.array(text(300)).max(6).optional(),
      customerNote: optText(600),
    })
    .optional(),
  removePhotos: z.array(z.string().max(300)).max(20).optional(),
  amendmentReason: optText(500),
  complete: z.boolean().optional(),
});

const listRecords = z.object({
  q: optText(100),
  status: opt(z.enum(['draft', 'completed', 'void'])),
  technician: opt(z.string().regex(/^[a-f\d]{24}$/i)),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const voidRecord = z.object({ reason: text(500).min(5, 'Give a reason of at least 5 characters') });
const summarize = z.object({ regenerate: z.boolean().optional() });

// ---- customers ----------------------------------------------------------------
const realDate = (v) => {
  const d = new Date(`${v.slice(0, 10)}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v.slice(0, 10); // Feb 30 rolls over to March otherwise
};
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2})?)?$/, 'Use YYYY-MM-DD').refine(realDate, 'Not a real date').transform((v) => new Date(`${v.slice(0, 10)}T00:00:00.000Z`));
const cents = z.number().int('Amounts must be whole cents').min(0).max(1e10);
const addressFields = {
  street: optText(200), unit: optText(40), city: optText(100), province: opt(province), postal: opt(z.string().trim().toUpperCase().max(12)),
};
const customer = z.object({
  type: z.enum(['residential', 'commercial', 'property_manager']).default('residential'),
  status: z.enum(['lead', 'active', 'inactive']).default('active'),
  name: text(160).min(1, 'Name is required'),
  contactName: optText(160),
  email: opt(email),
  phone: optText(40),
  altPhone: optText(40),
  billing: z.object(addressFields).default({}),
  sites: z.array(z.object({ _id: opt(id), label: optText(80), ...addressFields, accessNotes: optText(500) })).max(50).default([]),
  tags: z.array(text(40).min(1)).max(20).default([]).transform((t) => [...new Set(t)]),
  source: optText(80),
  paymentTermsDays: opt(z.number().int().min(0).max(180)),
  notes: optText(4000),
  consent: z.object({ status: z.enum(['none', 'implied', 'express']), source: optText(200), at: opt(day) }).optional(),
  unsubscribed: z.boolean().optional(),
  resubscribe: z.boolean().optional(),
  allowDuplicate: z.boolean().optional(),
});
const paging = { page: z.coerce.number().int().min(1).max(1000).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) };
const listCustomers = z.object({
  q: optText(100),
  status: opt(z.enum(['lead', 'active', 'inactive', 'archived'])),
  type: opt(z.enum(['residential', 'commercial', 'property_manager'])),
  tag: optText(40),
  ...paging,
});

// ---- billing --------------------------------------------------------------------
const tax = z.object({ name: text(20).min(1), rate: z.number().min(0).max(30), number: optText(40) });
const billingSettings = z.object({
  chargeTax: z.boolean(),
  taxes: z.array(tax).max(4),
  termsDays: z.number().int().min(0).max(180),
  invoicePrefix: z.string().trim().regex(/^[A-Za-z0-9-]{1,8}$/, 'Use 1 to 8 letters, numbers or dashes'),
  paymentInstructions: optText(1000),
  footerNote: optText(1000),
  services: z.array(z.object({ name: text(160).min(1), priceCents: cents })).max(50),
});
const invoice = z.object({
  customerId: id,
  recordId: opt(id),
  issueDate: day,
  dueDate: day,
  serviceAddress: optText(400),
  province: opt(province),
  items: z.array(z.object({
    description: text(500).min(1, 'Describe each line'),
    quantity: z.number().min(0).max(100000).refine((q) => Math.abs(q * 100 - Math.round(q * 100)) < 1e-6, 'Use at most two decimals'),
    unitCents: cents,
    taxable: z.boolean().default(true),
  })).max(100),
  discount: z.object({ type: z.enum(['none', 'percent', 'amount']), value: z.number().min(0).max(1e10) }).default({ type: 'none', value: 0 }),
  taxes: z.array(tax).max(4),
  notes: optText(2000),
  paymentInstructions: text(1000).optional(), // '' = none on this invoice, missing = company default
}).refine((i) => i.dueDate >= i.issueDate, { path: ['dueDate'], message: 'The due date is before the issue date' })
  .refine((i) => i.discount.type !== 'percent' || i.discount.value <= 100, { path: ['discount'], message: 'A discount cannot be more than 100%' });
const listInvoices = z.object({
  q: optText(100),
  status: opt(z.enum(['draft', 'open', 'overdue', 'paid', 'void'])),
  customer: opt(id),
  ...paging,
});
const sendInvoice = z.object({ to: opt(email), subject: text(200).min(1), message: text(5000).min(1) });
const payment = z.object({
  amountCents: cents.min(1, 'Enter an amount'),
  method: z.enum(['etransfer', 'cash', 'cheque', 'card', 'bank', 'other']),
  date: day,
  reference: optText(120),
  sendReceipt: z.boolean().optional(),
});
const expense = z.object({
  date: day,
  vendor: text(160).min(1, 'Who was paid?'),
  category: z.enum(require('../models/Expense').CATEGORIES),
  amountCents: cents.min(1, 'Enter an amount'),
  taxCents: cents.default(0),
  reference: optText(120),
  notes: optText(1000),
}).refine((e) => e.taxCents <= e.amountCents, { path: ['taxCents'], message: 'Tax cannot be more than the total' });
const dateRange = z.object({ from: day, to: day }).refine((r) => r.from <= r.to, { message: 'The start date is after the end date' })
  .refine((r) => r.to - r.from <= 366 * 5 * 86400000, { message: 'Choose five years or less' });

// ---- messages and marketing ---------------------------------------------------------
const listMessages = z.object({
  q: optText(100),
  channel: opt(z.enum(['email', 'call', 'sms', 'note', 'visit'])),
  status: opt(z.enum(['queued', 'sent', 'simulated', 'failed', 'skipped', 'logged'])),
  customer: opt(id),
  ...paging,
});
const sendMessage = z.object({ customerId: id, subject: text(200).min(1, 'Add a subject'), body: text(10000).min(1, 'Write a message') });
const logMessage = z.object({
  customerId: id,
  channel: z.enum(['call', 'sms', 'note', 'visit', 'email']),
  direction: z.enum(['outbound', 'inbound']).default('outbound'),
  body: text(10000).min(1, 'Add a few words about it'),
});
const segment = z.object({
  type: z.enum(['', 'residential', 'commercial', 'property_manager']).default(''),
  status: z.enum(['', 'lead', 'active', 'inactive']).default(''),
  tag: z.string().trim().max(40).default(''),
  notServicedMonths: z.number().int().min(0).max(60).default(0),
});
const campaign = z.object({ name: text(120).min(1, 'Name the campaign'), subject: text(200).default(''), body: text(10000).default(''), segment: segment.prefault({}) });
const launchCampaign = z.object({ scheduledFor: opt(z.coerce.date()) });
const automations = z.object({
  invoiceDueSoon: z.object({ enabled: z.boolean(), days: z.number().int().min(1).max(14) }),
  invoiceOverdue: z.object({ enabled: z.boolean(), days: z.array(z.number().int().min(1).max(120)).min(1, 'Choose at least one day').max(5) }),
  followUp: z.object({ enabled: z.boolean(), days: z.number().int().min(1).max(14) }),
  serviceDue: z.object({ enabled: z.boolean(), months: z.number().int().min(1).max(24) }),
});

module.exports = {
  customer, listCustomers, billingSettings, invoice, listInvoices, sendInvoice, payment, expense, dateRange,
  listMessages, sendMessage, logMessage, segment, campaign, launchCampaign, automations,
  register, login, changePassword, updateProfile, updateOrg, createMember, updateMember,
  product, recordBody, listRecords, voidRecord, summarize,
};
