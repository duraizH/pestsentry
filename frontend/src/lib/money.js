// Money is integer cents everywhere; only inputs and labels use dollars.
const cad = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const cadShort = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 });
const cadCompact = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', notation: 'compact', maximumFractionDigits: 1 });

export const money = (c) => cad.format((c || 0) / 100);
export const moneyShort = (c) => cadShort.format((c || 0) / 100);
export const moneyCompact = (c) => cadCompact.format((c || 0) / 100);

/** "1,250.5" and "1 250,50" both work. Returns NaN when it is not an amount. */
export function toCents(v) {
  const s = String(v ?? '').trim().replace(/,(\d{1,2})$/, '.$1').replace(/[$,\s]/g, ''); // a comma before the last two digits is a decimal comma
  if (s === '') return 0;
  return /^\d*\.?\d{0,2}$/.test(s) && s !== '.' ? Math.round(Number(s) * 100) : NaN;
}
export const toDollars = (c) => (c ? (c / 100).toFixed(2) : '');

export const lineCents = (i) => Math.round((Math.round((Number(i.quantity) || 0) * 100) * (i.unitCents || 0)) / 100);

/** Live preview while editing. Mirrors backend/src/lib/money.js, which has the final say. */
export function computeTotals({ items, discount, taxes }) {
  const subtotalCents = items.reduce((n, i) => n + lineCents(i), 0);
  const taxableSub = items.reduce((n, i) => n + (i.taxable === false ? 0 : lineCents(i)), 0);
  let discountCents = 0;
  if (discount.type === 'percent') discountCents = Math.round((subtotalCents * Math.round((discount.value || 0) * 100)) / 10000);
  if (discount.type === 'amount') discountCents = Math.round(discount.value || 0);
  discountCents = Math.max(0, Math.min(subtotalCents, discountCents));
  const base = taxableSub - (subtotalCents ? Math.round((discountCents * taxableSub) / subtotalCents) : 0);
  const taxLines = taxes.map((t) => ({ ...t, cents: Math.round((base * Math.round((t.rate || 0) * 1000)) / 100000) }));
  const taxCents = taxLines.reduce((n, t) => n + t.cents, 0);
  return { subtotalCents, discountCents, taxLines, taxCents, totalCents: subtotalCents - discountCents + taxCents };
}

/** Today's calendar date where the user is, as YYYY-MM-DD. */
export const todayInput = () => new Date().toLocaleDateString('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });
export function addDaysInput(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
