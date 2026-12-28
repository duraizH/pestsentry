'use strict';
const logger = require('../lib/logger');
const mailer = require('../lib/mailer');
const Organization = require('../models/Organization');
const { localHour } = require('../lib/dates');
const { processQueue } = require('./messaging/send');
const { processCampaigns } = require('./messaging/campaigns');
const { runAutomations } = require('./messaging/automations');

// Background email work, run inside the API process. Every step claims its
// work atomically in MongoDB, so any number of instances can run it.
let running = null; // the tick in progress
let stopping = false;

async function tick() {
  if (running || stopping) return;
  let done;
  running = new Promise((resolve) => { done = resolve; });
  try {
    await processCampaigns();
    while (!stopping && await processQueue(50, () => stopping));
    await processCampaigns(); // mark finished campaigns as sent
  } catch (err) {
    logger.error({ err }, 'email worker failed');
  } finally {
    running = null;
    done();
  }
}

/** Reminders go out between 9:00 and 17:00 where the company is. */
async function automationsTick(now = new Date()) {
  if (!mailer.usable) return;
  const orgs = await Organization.find({
    $or: ['invoiceDueSoon', 'invoiceOverdue', 'followUp', 'serviceDue'].map((k) => ({ [`automations.${k}.enabled`]: true })),
  });
  for (const org of orgs) {
    const hour = localHour(org, now);
    if (hour < 9 || hour >= 17) continue;
    await runAutomations(org).catch((err) => logger.error({ err, orgId: String(org._id) }, 'reminders failed'));
  }
}

function start() {
  const timers = [
    setInterval(tick, 15_000),
    setInterval(() => automationsTick().then(tick).catch((err) => logger.error({ err }, 'reminders failed')), 10 * 60_000),
  ];
  timers.forEach((t) => t.unref());
  tick();
  return () => {
    stopping = true;
    timers.forEach(clearInterval);
    return running;
  };
}

module.exports = { start, tick, automationsTick };
