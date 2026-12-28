'use strict';

// Province-specific documentation rules, kept as data so a province can be
// added or corrected without touching code.
//
// `verified` states how far the rule set was checked against the regulation
// text. Only Ontario has been partly checked; every other province uses the
// conservative Canadian baseline until its regulation is reviewed. Anything a
// company relies on for an inspection must be confirmed against the current
// regulation (see docs/COMPLIANCE-CANADA.md).

const BASELINE_REQUIRED = [
  { path: 'jobNumber', label: 'Unique job number' },
  { path: 'site.street', label: 'Street address of the treated property' },
  { path: 'site.city', label: 'City' },
  { path: 'site.province', label: 'Province' },
  { path: 'service.date', label: 'Date of service' },
  { path: 'service.startTime', label: 'Start time' },
  { path: 'service.targetPests', label: 'Target pest(s)' },
  { path: 'applicator.name', label: 'Technician / applicator name' },
  { path: 'applicator.licenceNumber', label: 'Technician licence / certificate number' },
  { path: 'operator.companyName', label: 'Operator (company) name' },
  { path: 'operator.licenceNumber', label: 'Operator licence number' },
];

// Required on every pesticide application line.
const APPLICATION_REQUIRED = [
  { path: 'productName', label: 'Product name' },
  { path: 'pcpNumber', label: 'PCP registration number (Pest Control Products Act)' },
  { path: 'amount', label: 'Amount applied' },
  { path: 'unit', label: 'Unit of amount' },
  { path: 'method', label: 'Application method' },
  { path: 'locations', label: 'Where it was placed / applied' },
];

const BASELINE_RECOMMENDED = [
  { path: 'site.postal', label: 'Postal code' },
  { path: 'service.endTime', label: 'Finish time' },
  { path: 'customer.name', label: 'Customer / occupant name' },
  { path: 'customerPrecautions.instructions', label: 'Precautions / re-entry instructions given to the customer' },
  { path: 'service.observations', label: 'Inspection findings' },
  { path: 'signature.signedAt', label: 'Customer acknowledgement' },
];

const baseline = (overrides = {}) => ({
  required: BASELINE_REQUIRED,
  applicationRequired: APPLICATION_REQUIRED,
  recommended: BASELINE_RECOMMENDED,
  retentionYears: 3,
  verified: 'baseline',
  authority: 'Provincial pesticide regulator',
  notes: 'Canadian baseline. Confirm against your provincial regulation before relying on it in an inspection.',
  ...overrides,
});

const PROVINCES = {
  ON: baseline({
    name: 'Ontario',
    retentionYears: 2,
    verified: 'partial',
    authority: 'Ministry of the Environment, Conservation and Parks: Pesticides Act, O. Reg. 63/09',
    notes:
      'Extermination records must be kept at least 2 years after the extermination is complete and must record each location where pesticide was placed. Product is identified by its PCP registration number. Licence-number requirements follow common practice and should be confirmed against s. 1.2 and the extermination provisions of O. Reg. 63/09.',
  }),
  BC: baseline({ name: 'British Columbia', authority: 'Integrated Pest Management Act and Regulation' }),
  AB: baseline({ name: 'Alberta', authority: 'Environmental Protection and Enhancement Act: Pesticide regulations' }),
  SK: baseline({ name: 'Saskatchewan' }),
  MB: baseline({ name: 'Manitoba' }),
  QC: baseline({ name: 'Québec', authority: 'Loi sur les pesticides / Code de gestion des pesticides' }),
  NB: baseline({ name: 'New Brunswick' }),
  NS: baseline({ name: 'Nova Scotia' }),
  PE: baseline({ name: 'Prince Edward Island' }),
  NL: baseline({ name: 'Newfoundland and Labrador' }),
  YT: baseline({ name: 'Yukon' }),
  NT: baseline({ name: 'Northwest Territories' }),
  NU: baseline({ name: 'Nunavut' }),
};

const PROVINCE_CODES = Object.keys(PROVINCES);

function getProvinceRules(code) {
  return PROVINCES[code] || baseline({ name: code || 'Unknown' });
}

module.exports = { PROVINCES, PROVINCE_CODES, getProvinceRules };
