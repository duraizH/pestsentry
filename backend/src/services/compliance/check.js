'use strict';
const { getProvinceRules } = require('../../config/provinces');

function get(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function isFilled(v) {
  if (v == null) return false;
  if (typeof v === 'string') return v.trim().length > 0;
  if (Array.isArray(v)) return v.some(isFilled);
  if (typeof v === 'number') return Number.isFinite(v);
  if (v instanceof Date) return !Number.isNaN(v.getTime());
  return true;
}

const PCP_RE = /^\d{3,6}$/;

/**
 * Check a record (plain object) against its province's documentation rules.
 * Returns { ok, province, missing[], warnings[], rules } where `missing` blocks
 * completion and `warnings` are recommended fields or suspicious values.
 */
function checkCompliance(record) {
  const province = get(record, 'site.province') || 'ON';
  const rules = getProvinceRules(province);
  const missing = [];
  const warnings = [];

  for (const f of rules.required) {
    if (!isFilled(get(record, f.path))) missing.push({ path: f.path, label: f.label });
  }

  const apps = Array.isArray(record.applications) ? record.applications : [];
  const nonChem = Array.isArray(record.nonChemical) ? record.nonChemical.filter(isFilled) : [];
  if (apps.length === 0 && nonChem.length === 0) {
    missing.push({ path: 'applications', label: 'At least one product application or non-chemical measure' });
  }

  apps.forEach((a, i) => {
    for (const f of rules.applicationRequired) {
      if (!isFilled(a && a[f.path])) {
        missing.push({ path: `applications.${i}.${f.path}`, label: `Product ${i + 1}: ${f.label}` });
      }
    }
    if (a && isFilled(a.pcpNumber) && !PCP_RE.test(String(a.pcpNumber).trim())) {
      warnings.push({
        path: `applications.${i}.pcpNumber`,
        label: `Product ${i + 1}: PCP number "${a.pcpNumber}" is not the usual 3 to 6 digits`,
      });
    }
    if (a && isFilled(a.amount) && Number(a.amount) <= 0) {
      warnings.push({ path: `applications.${i}.amount`, label: `Product ${i + 1}: amount should be greater than zero` });
    }
  });

  for (const f of rules.recommended) {
    if (!isFilled(get(record, f.path))) warnings.push({ path: f.path, label: `Recommended: ${f.label}` });
  }

  return {
    ok: missing.length === 0,
    province,
    missing,
    warnings,
    rules: {
      name: rules.name,
      authority: rules.authority,
      retentionYears: rules.retentionYears,
      verified: rules.verified,
      notes: rules.notes,
    },
  };
}

function retentionDate(completedAt, province) {
  const d = new Date(completedAt);
  d.setFullYear(d.getFullYear() + getProvinceRules(province).retentionYears);
  return d;
}

module.exports = { checkCompliance, retentionDate, isFilled, get };
