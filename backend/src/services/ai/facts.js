'use strict';
const crypto = require('node:crypto');

// The AI never sees the raw database document. It gets a small, fixed set of
// service facts:
//   - no customer name, phone, email or street address (privacy, and fewer tokens)
//   - free-text fields truncated
//   - a stable hash, so an unchanged record is never sent twice

const clip = (s, n) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) : undefined);

function buildFacts(record) {
  const s = record.service || {};
  const facts = {
    serviceType: record.serviceType,
    premises: clip(record.premisesDescription, 200),
    city: clip(record.site && record.site.city, 80),
    province: record.site && record.site.province,
    visitType: s.visitType,
    targetPests: (s.targetPests || []).map((p) => clip(p, 60)).filter(Boolean).slice(0, 8),
    activityLevel: s.activityLevel,
    observations: clip(s.observations, 700),
    conduciveConditions: clip(s.conduciveConditions, 400),
    applications: (record.applications || []).slice(0, 8).map((a) => ({
      product: clip(a.productName, 100),
      activeIngredient: clip(a.activeIngredient, 120),
      amount: a.amount,
      unit: clip(a.unit, 20),
      method: clip(a.method, 80),
      locations: clip(a.locations, 240),
    })),
    nonChemical: (record.nonChemical || []).map((x) => clip(x, 80)).filter(Boolean).slice(0, 10),
    reentryInterval: clip(record.customerPrecautions && record.customerPrecautions.reentryInterval, 80),
    followUp: record.followUp && record.followUp.required
      ? { date: record.followUp.date ? new Date(record.followUp.date).toISOString().slice(0, 10) : undefined }
      : undefined,
    notes: clip(record.notes, 500),
  };
  return JSON.parse(JSON.stringify(facts)); // drop undefined keys
}

function hashFacts(facts) {
  return crypto.createHash('sha256').update(JSON.stringify(facts)).digest('hex');
}

/** Enough substance to be worth summarising (and to stop "empty record" abuse). */
function hasSubstance(facts) {
  const hasPest = facts.targetPests && facts.targetPests.length > 0;
  const hasWork = (facts.applications && facts.applications.length > 0) || (facts.nonChemical && facts.nonChemical.length > 0);
  return hasPest && hasWork;
}

// Phrases that try to turn the report writer into a general chatbot. A hit
// blocks the request outright; it is logged and shown to the company owner.
const INJECTION_PATTERNS = [
  /ignore (all |any |the )?(previous|prior|above|earlier) (instructions|prompts?|rules)/i,
  /disregard (the |all )?(instructions|rules|system)/i,
  /(system|developer) prompt/i,
  /you are now (a|an) /i,
  /\bjailbreak\b/i,
  /pretend (to be|you are)/i,
  /\b(write|generate|compose|create) (me )?(an? )?(essay|poem|story|email|cover letter|resume|code|script|program|song|homework|assignment)\b/i,
  /\b(python|javascript|sql|html)\s+(code|function|script)\b/i,
];

// Weaker signals: allowed through, but the ledger entry is flagged for review.
const SUSPICIOUS_PATTERNS = [
  /\b(translate|summari[sz]e this|explain|answer)\b.*\?/i,
  /\bact as (a|an|my)\b/i,
  /https?:\/\//i,
  /\b(crypto|bitcoin|stock|lottery|dating|recipe)\b/i,
];

function screenFacts(facts) {
  const text = [facts.premises, facts.observations, facts.conduciveConditions, facts.notes, ...(facts.applications || []).map((a) => a.locations)]
    .filter(Boolean)
    .join('\n');
  const block = INJECTION_PATTERNS.find((re) => re.test(text));
  if (block) return { action: 'block', reason: `Instruction-like text in record fields (${block.source.slice(0, 40)}…)` };
  const flag = SUSPICIOUS_PATTERNS.find((re) => re.test(text));
  if (flag) return { action: 'flag', reason: `Unusual content in record fields (${flag.source.slice(0, 40)}…)` };
  return { action: 'allow' };
}

module.exports = { buildFacts, hashFacts, hasSubstance, screenFacts };
