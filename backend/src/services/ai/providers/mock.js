'use strict';

// Deterministic stand-in used in development, tests and demos when no API key
// is configured. It writes the same shape of output from the facts alone.
async function generate(facts) {
  const pests = (facts.targetPests || []).join(', ') || 'pest activity';
  const products = (facts.applications || []).map((a) => a.product).filter(Boolean);
  const where = (facts.applications || []).map((a) => a.locations).filter(Boolean)[0];
  const visit = String(facts.visitType || 'service').replace('_', '-');
  const summary = [
    `${/^[aeiou]/i.test(visit) ? 'An' : 'A'} ${visit} visit was completed for ${pests} at a ${String(facts.serviceType || 'residential').replace('_', ' ')} property.`,
    facts.activityLevel ? `Activity was assessed as ${facts.activityLevel}.` : '',
    products.length ? `Treatment used ${products.join(', ')}${where ? `, applied to ${where}` : ''}.` : '',
    facts.nonChemical && facts.nonChemical.length ? `Non-chemical measures: ${facts.nonChemical.join(', ')}.` : '',
  ].filter(Boolean).join(' ');

  return {
    output: {
      summary,
      findings: [facts.observations, facts.conduciveConditions].filter(Boolean).map((s) => s.slice(0, 200)),
      recommendations: ['Keep food sealed and remove clutter near treated areas.', 'Report any new activity before the follow-up visit.'],
      customerNote: facts.reentryInterval
        ? `Re-entry: ${facts.reentryInterval}. Please follow the precautions provided by your technician.`
        : 'Please follow the precautions provided by your technician.',
      relevant: true,
    },
    model: 'mock',
    inputTokens: 0,
    outputTokens: 0,
  };
}

module.exports = { name: 'mock', generate };
