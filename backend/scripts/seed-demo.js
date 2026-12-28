'use strict';
/* eslint-disable no-console */
// Fill a local server with a demo company, through the public API.
//
//   node scripts/seed-demo.js [http://localhost:3001]
//
// Sign in with demo@pestsentry.test / demo-password-1. All customers use
// example.com addresses, which can never receive mail.
const base = process.argv[2] || 'http://localhost:3001';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) {
  console.error('Demo data only goes into a local server.');
  process.exit(1);
}
const EMAIL = 'demo@pestsentry.test';
const PASSWORD = 'demo-password-1';
let token;
async function call(method, path, body) {
  const res = await fetch(`${base}/api${path}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${data.error}`);
  return data;
}
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

const CUSTOMERS = [
  ['Priya Raman', 'residential', '48 Glenrose Ave', 'Toronto', 'M4T 1K6', ['basement'], 'express'],
  ['Harbour Street Bistro', 'commercial', '212 Harbour St', 'Toronto', 'M5J 1B4', ['restaurant', 'monthly'], 'express', 'Marco Bellini'],
  ['Daniel Okafor', 'residential', '9 Birchmount Rd', 'Scarborough', 'M1N 3H4', [], null],
  ['Lakeview Property Management', 'property_manager', '1500 Lake Shore Blvd W', 'Toronto', 'M6K 3C1', ['multi-unit', 'monthly'], 'express', 'Susan Tremblay'],
  ['Annie Leclerc', 'residential', '77 Pape Ave', 'Toronto', 'M4M 2V5', [], null],
  ['Maple Grain Bakery', 'commercial', '31 Ossington Ave', 'Toronto', 'M6J 2Y9', ['restaurant'], null, 'Theo Park'],
  ['Wei Zhang', 'residential', '640 Finch Ave E', 'North York', 'M2K 2E6', ['wildlife'], 'express'],
  ['Northgate Storage', 'commercial', '88 Rexdale Blvd', 'Etobicoke', 'M9W 1P1', ['warehouse'], null, 'Bill Harmon'],
];
const JOBS = [
  // customer, days ago, pest, price, days to pay (null = unpaid), follow-up in days
  [0, 200, 'Carpenter ants', 28500, 6], [1, 170, 'German cockroach', 42000, 12], [2, 150, 'House mouse', 24900, 3], [3, 128, 'Bed bugs', 118000, 25],
  [4, 110, 'Wasps / hornets', 17500, 1], [1, 96, 'German cockroach', 42000, 14], [5, 74, 'Stored product pests', 36500, 9], [6, 61, 'Raccoons', 45000, null],
  [3, 45, 'Bed bugs', 96000, 20], [7, 38, 'Norway rat', 52500, null], [1, 30, 'Fruit flies', 42000, 8], [0, 16, 'Silverfish', 19500, null],
  [2, 9, 'House mouse', 24900, 2, 1], [5, 4, 'Pharaoh ants', 31000, null, 10],
];
const EXPENSES = [
  [180, 'Gardex Chemicals', 'products', 64200], [150, 'Petro-Canada', 'fuel', 21800], [122, 'Intact Insurance', 'insurance', 118000], [95, 'Gardex Chemicals', 'products', 48800],
  [70, 'Canadian Tire', 'equipment', 23700], [48, 'Petro-Canada', 'fuel', 24100], [33, 'Gardex Chemicals', 'products', 39500], [12, 'Rogers Business', 'office', 13600], [5, 'Petro-Canada', 'fuel', 19800],
];

(async () => {
  const s = await call('POST', '/auth/register', { companyName: 'Northline Pest Control', province: 'ON', operatorLicenceNumber: 'OP-20418', name: 'Demo Owner', email: EMAIL, password: PASSWORD });
  token = s.accessToken;
  await call('PATCH', '/auth/me', { licenceNumber: 'EX-71182' });
  await call('PATCH', '/org', { address: '400 Dundas St E, Toronto ON M5A 2A5', phone: '416-555-0142', email: 'office@example.com' });
  await call('PATCH', '/org/billing', {
    chargeTax: true, taxes: [{ name: 'HST', rate: 13, number: '123456789 RT0001' }], termsDays: 14, invoicePrefix: 'NL',
    paymentInstructions: 'Interac e-Transfer to billing@example.com\nCheques payable to Northline Pest Control', footerNote: 'Treatments are covered by our 60-day guarantee.',
    services: [{ name: 'Rodent control, initial visit', priceCents: 24900 }, { name: 'Ant treatment', priceCents: 19500 }, { name: 'Monthly commercial service', priceCents: 42000 }, { name: 'Bed bug treatment, per unit', priceCents: 48000 }],
  });
  const product = await call('POST', '/products', { name: 'Maxforce FC Magnum', pcpNumber: '29577', activeIngredient: 'Fipronil', formulation: 'Gel', defaultUnit: 'g' });

  const customers = [];
  for (const [name, type, street, city, postal, tags, consent, contactName] of CUSTOMERS) {
    const slug = name.toLowerCase().replace(/[^a-z]+/g, '.');
    const address = { street, city, province: 'ON', postal };
    customers.push(await call('POST', '/customers', {
      name, type, contactName, tags, email: `${slug}@example.com`, phone: `416-555-01${String(10 + customers.length)}`, billing: address, sites: [address],
      ...(consent && { consent: { status: consent, source: 'Signed service agreement' } }),
    }));
  }
  await call('POST', '/customers', { name: 'Olive & Thyme Catering', type: 'commercial', status: 'lead', contactName: 'Nadia Haddad', email: 'nadia@example.com', phone: '416-555-0177', source: 'Website' });

  for (const [n, ago, pest, price, paidAfter, followUp] of JOBS) {
    const c = customers[n];
    const rec = await call('POST', '/records', {
      customerId: c.id, serviceType: c.type === 'residential' ? 'residential' : 'commercial', site: c.sites[0], customer: { name: c.name, email: c.email, phone: c.phone },
      service: { date: day(-ago), startTime: '09:30', endTime: '10:45', visitType: 'routine', targetPests: [pest], activityLevel: 'moderate', observations: `${pest} activity found and treated.` },
      applications: [{ productId: product.id, amount: 12, unit: 'g', method: 'Gel bait', locations: 'Kitchen and utility room' }],
      followUp: followUp ? { required: true, date: day(followUp), notes: 'Check monitors' } : { required: false }, complete: true,
    });
    const start = await call('GET', `/invoices/new?record=${rec.id}`);
    const inv = await call('POST', '/invoices', {
      customerId: c.id, recordId: rec.id, issueDate: day(-ago), dueDate: day(-ago + 14), serviceAddress: start.serviceAddress, province: 'ON', taxes: start.taxes, notes: start.notes,
      paymentInstructions: start.paymentInstructions, items: [{ ...start.items[0], unitCents: price }],
    });
    if (ago === 4) continue; // leave one draft to review
    await call('POST', `/invoices/${inv.id}/send`, { subject: inv.email.subject, message: inv.email.body });
    if (paidAfter !== null) await call('POST', `/invoices/${inv.id}/payments`, { amountCents: inv.totalCents, method: n % 2 ? 'cheque' : 'etransfer', date: day(-ago + paidAfter) });
  }
  for (const [ago, vendor, category, amountCents] of EXPENSES) {
    await call('POST', '/finance/expenses', { date: day(-ago), vendor, category, amountCents, taxCents: Math.round((amountCents * 13) / 113) });
  }
  await call('POST', '/messages/log', { customerId: customers[6].id, channel: 'call', direction: 'inbound', body: 'Asked about paying the raccoon invoice in two parts. Agreed.' });
  await call('POST', '/marketing/campaigns', { name: 'Winter rodent-proofing', subject: 'Keep mice out this winter', body: 'Hi {{first_name}},\n\nMice look for a warm place to live as the nights get cold. We can find and seal the gaps they use.\n\nReply to this email or call {{company_phone}} to book.', segment: { status: 'active' } });
  console.log(`Demo company ready. Sign in with ${EMAIL} / ${PASSWORD}`);
})().catch((err) => {
  console.error(/409/.test(err.message) ? `Demo company already exists. Sign in with ${EMAIL} / ${PASSWORD}` : err.message);
  process.exit(1);
});
