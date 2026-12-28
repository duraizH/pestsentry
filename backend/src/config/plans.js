'use strict';

// Subscription plans. AI summaries are the only per-use cost we carry, so each
// plan caps them per organization per calendar month. Seats cap how many
// accounts an organization can create. Prices are CAD per month and are shown
// on the marketing page; billing integration reads the plan id.
const PLANS = {
  trial: { id: 'trial', name: 'Trial', priceCad: 0, seats: 3, aiSummariesPerMonth: 40, trialDays: 14 },
  solo: { id: 'solo', name: 'Solo', priceCad: 39, seats: 1, aiSummariesPerMonth: 150 },
  team: { id: 'team', name: 'Team', priceCad: 129, seats: 10, aiSummariesPerMonth: 1000 },
  business: { id: 'business', name: 'Business', priceCad: 349, seats: 40, aiSummariesPerMonth: 4000 },
};

function getPlan(id) {
  return PLANS[id] || PLANS.trial;
}

module.exports = { PLANS, getPlan };
