'use strict';

// Default sales taxes by province of supply (percent). Work on a property is
// taxed where the property is. Provincial sales tax in BC, SK and MB depends on
// the service and the company's registration, so it is never added silently:
// a company adds it in Settings once its accountant confirms it applies.
const HST = (rate) => [{ name: 'HST', rate }];
const GST = [{ name: 'GST', rate: 5 }];

const PROVINCE_TAXES = {
  ON: HST(13),
  NB: HST(15),
  NL: HST(15),
  PE: HST(15),
  NS: HST(14),
  QC: [{ name: 'GST', rate: 5 }, { name: 'QST', rate: 9.975 }],
  AB: GST, BC: GST, MB: GST, SK: GST, NT: GST, NU: GST, YT: GST,
};

const TIME_ZONES = {
  ON: 'America/Toronto', QC: 'America/Toronto', NS: 'America/Halifax', NB: 'America/Moncton', PE: 'America/Halifax',
  NL: 'America/St_Johns', MB: 'America/Winnipeg', SK: 'America/Regina', AB: 'America/Edmonton', BC: 'America/Vancouver',
  YT: 'America/Whitehorse', NT: 'America/Yellowknife', NU: 'America/Iqaluit',
};

/** Taxes for a new invoice: the company's own set at home, province defaults elsewhere. */
function defaultTaxes(org, province) {
  const billing = org.billing || {};
  if (billing.chargeTax === false) return [];
  const home = org.province || 'ON';
  const place = province || home;
  const own = (billing.taxes || []).map((t) => ({ name: t.name, rate: t.rate, number: t.number || '' }));
  if (org.province !== null && place === home && own.length) return own;
  return (PROVINCE_TAXES[place] || GST).map((t) => ({
    ...t,
    // One CRA registration number covers both GST and HST.
    number: (own.find((o) => o.name === t.name || (/^[GH]ST$/.test(o.name) && /^[GH]ST$/.test(t.name))) || {}).number || '',
  }));
}

/** After a move to another province: the new province's taxes, keeping registration numbers that still apply. */
const taxesAfterMove = (org) => defaultTaxes({ ...org, province: null, billing: { ...org.billing, chargeTax: true } }, org.province);

module.exports = { PROVINCE_TAXES, TIME_ZONES, defaultTaxes, taxesAfterMove };
