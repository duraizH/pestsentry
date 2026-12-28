'use strict';

// All money is integer cents. Quantities allow two decimals (hours, metres).
const lineCents = (item) => Math.round((Math.round((item.quantity || 0) * 100) * (item.unitCents || 0)) / 100);

/** Totals for a set of lines. Discounts come off before tax, spread evenly over taxable and non-taxable lines. */
function computeTotals({ items = [], discount, taxes = [] }) {
  const subtotalCents = items.reduce((n, i) => n + lineCents(i), 0);
  const taxableSub = items.reduce((n, i) => n + (i.taxable === false ? 0 : lineCents(i)), 0);
  const d = discount || {};
  let discountCents = 0;
  if (d.type === 'percent') discountCents = Math.round((subtotalCents * Math.round((d.value || 0) * 100)) / 10000);
  if (d.type === 'amount') discountCents = Math.round(d.value || 0);
  discountCents = Math.max(0, Math.min(subtotalCents, discountCents));

  const taxableBase = taxableSub - (subtotalCents ? Math.round((discountCents * taxableSub) / subtotalCents) : 0);
  const taxLines = taxes.map((t) => ({
    name: t.name,
    rate: t.rate,
    number: t.number || '',
    cents: Math.round((taxableBase * Math.round(t.rate * 1000)) / 100000),
  }));
  const taxCents = taxLines.reduce((n, t) => n + t.cents, 0);
  return { subtotalCents, discountCents, taxLines, taxCents, totalCents: subtotalCents - discountCents + taxCents };
}

const fmt = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const formatCents = (c) => fmt.format((c || 0) / 100);

module.exports = { lineCents, computeTotals, formatCents };
