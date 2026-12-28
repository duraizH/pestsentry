'use strict';
const { TIME_ZONES } = require('../config/taxes');

// Calendar dates (issue date, due date, payment date) are stored as UTC
// midnight. "Today" depends on where the company is, not where the server is.
const DAY = 86400000;
const zone = (org) => TIME_ZONES[org.province] || 'America/Toronto';

const todayKey = (org, now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: zone(org), year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
const today = (org, now) => new Date(`${todayKey(org, now)}T00:00:00.000Z`);
const localHour = (org, now = new Date()) =>
  Number(new Intl.DateTimeFormat('en-CA', { timeZone: zone(org), hour: 'numeric', hourCycle: 'h23' }).format(now));

const addDays = (d, n) => new Date(new Date(d).getTime() + n * DAY);
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / DAY);

/** Shift by whole months, clamping to the last day (Aug 31 - 6 months = Feb 28). */
function addMonths(d, n) {
  const x = new Date(d);
  const day = x.getUTCDate();
  x.setUTCDate(1);
  x.setUTCMonth(x.getUTCMonth() + n);
  x.setUTCDate(Math.min(day, new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate()));
  return x;
}

const longDate = (d) => (d ? new Date(d).toLocaleDateString('en-CA', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' }) : '');

module.exports = { DAY, today, todayKey, localHour, addDays, addMonths, daysBetween, longDate };
