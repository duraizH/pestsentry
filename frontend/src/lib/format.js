export const SERVICE_TYPES = {
  residential: 'Residential',
  commercial: 'Commercial',
  multi_unit: 'Multi-unit residential',
  food_service: 'Food service',
  industrial: 'Industrial',
  institutional: 'Institutional',
  other: 'Other',
};

export const VISIT_TYPES = {
  initial: 'Initial service',
  follow_up: 'Follow-up',
  routine: 'Routine / contract',
  emergency: 'Emergency',
  inspection: 'Inspection only',
};

export const ACTIVITY = {
  none: { label: 'None observed', tone: 'text-sentry-300 bg-sentry-400/10' },
  low: { label: 'Low', tone: 'text-lime-glow bg-lime-glow/10' },
  moderate: { label: 'Moderate', tone: 'text-amber-glow bg-amber-glow/10' },
  heavy: { label: 'Heavy', tone: 'text-pest-400 bg-pest-500/10' },
};

export const STATUS = {
  draft: { label: 'Draft', tone: 'text-amber-glow bg-amber-glow/10 ring-1 ring-amber-glow/25' },
  completed: { label: 'Completed', tone: 'text-sentry-300 bg-sentry-400/10 ring-1 ring-sentry-400/25' },
  void: { label: 'Void', tone: 'text-fog-400 bg-white/5 ring-1 ring-white/10 line-through' },
};

export const CUSTOMER_TYPES = { residential: 'Residential', commercial: 'Commercial', property_manager: 'Property manager' };
export const CUSTOMER_STATUS = {
  lead: { label: 'Lead', tone: 'text-lime-glow bg-lime-glow/10' },
  active: { label: 'Active', tone: 'text-sentry-300 bg-sentry-400/10' },
  inactive: { label: 'Inactive', tone: 'text-fog-400 bg-white/5' },
};
export const INVOICE_STATUS = {
  draft: { label: 'Draft', tone: 'text-fog-300 bg-white/5 ring-1 ring-white/10' },
  open: { label: 'Issued', tone: 'text-fog-100 bg-white/10' },
  sent: { label: 'Sent', tone: 'text-fog-100 bg-white/10' },
  viewed: { label: 'Viewed', tone: 'text-lime-glow bg-lime-glow/10' },
  partial: { label: 'Partly paid', tone: 'text-amber-glow bg-amber-glow/10' },
  overdue: { label: 'Overdue', tone: 'text-pest-400 bg-pest-500/10 ring-1 ring-pest-500/25' },
  paid: { label: 'Paid', tone: 'text-sentry-300 bg-sentry-400/10 ring-1 ring-sentry-400/25' },
  void: { label: 'Void', tone: 'text-fog-400 bg-white/5 line-through' },
};
export const MESSAGE_STATUS = {
  queued: { label: 'Waiting to send', tone: 'text-amber-glow bg-amber-glow/10' },
  sending: { label: 'Sending', tone: 'text-amber-glow bg-amber-glow/10' },
  sent: { label: 'Sent', tone: 'text-sentry-300 bg-sentry-400/10' },
  simulated: { label: 'Not delivered (preview)', tone: 'text-fog-300 bg-white/5 ring-1 ring-white/10' },
  failed: { label: 'Failed', tone: 'text-pest-400 bg-pest-500/10' },
  skipped: { label: 'Skipped', tone: 'text-fog-400 bg-white/5' },
  logged: { label: 'Logged', tone: 'text-fog-400 bg-white/5' },
};
export const MESSAGE_KINDS = {
  manual: 'Message', invoice: 'Invoice', receipt: 'Receipt', statement: 'Statement', reminder: 'Reminder', marketing: 'Service reminder', campaign: 'Campaign', test: 'Test',
};
export const PAYMENT_METHODS = { etransfer: 'Interac e-Transfer', cash: 'Cash', cheque: 'Cheque', card: 'Card', bank: 'Bank transfer', other: 'Other' };
export const EXPENSE_CATEGORIES = {
  products: 'Products & chemicals', equipment: 'Equipment', vehicle: 'Vehicle', fuel: 'Fuel', subcontractors: 'Subcontractors', wages: 'Wages',
  insurance: 'Insurance', licences: 'Licences & training', marketing: 'Marketing', office: 'Office & software', rent: 'Rent', other: 'Other',
};
export const MARKETING_BLOCK = {
  no_email: 'No email address on file',
  archived: 'Archived',
  unsubscribed: 'Unsubscribed from marketing',
  no_consent: 'No consent on file',
  consent_expired: 'Implied consent ran out (2 years since last service)',
};
export const PROVINCES = ['ON', 'BC', 'AB', 'SK', 'MB', 'QC', 'NB', 'NS', 'PE', 'NL', 'YT', 'NT', 'NU'];

export const COMMON_PESTS = [
  'German cockroach', 'American cockroach', 'Bed bugs', 'House mouse', 'Norway rat', 'Carpenter ants',
  'Pavement ants', 'Pharaoh ants', 'Wasps / hornets', 'Spiders', 'Silverfish', 'Earwigs', 'Fleas',
  'Stored product pests', 'Cluster flies', 'Fruit flies', 'Boxelder bugs', 'Raccoons', 'Squirrels', 'Pigeons',
];

export const NON_CHEMICAL = [
  'Inspection only', 'Snap traps placed', 'Glue boards / monitors placed', 'Tamper-resistant bait stations serviced',
  'Exclusion / sealing of entry points', 'Vacuuming', 'Steam treatment', 'Heat treatment', 'Sanitation recommendations given',
  'Mattress encasements installed', 'Nest removed',
];

export const METHODS = [
  'Crack and crevice', 'Spot treatment', 'Gel bait', 'Bait station', 'Perimeter spray', 'Dust application',
  'Void injection', 'Aerosol', 'Fumigation', 'Granular broadcast',
];

export const UNITS = ['g', 'kg', 'mL', 'L', 'oz', 'fl oz', 'stations', 'placements'];

export function fmtDate(d, opts = { year: 'numeric', month: 'short', day: 'numeric' }) {
  if (!d) return '—';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-CA', { timeZone: 'UTC', ...opts });
}

export function fmtDateTime(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString('en-CA', { dateStyle: 'medium', timeStyle: 'short' });
}

export function fmtAddress(site = {}) {
  if (!site?.street && !site?.city) return ''; // a province on its own is only a form default
  const line1 = [site.unit && `Unit ${site.unit}`, site.street].filter(Boolean).join(', ');
  const line2 = [site.city, site.province, site.postal].filter(Boolean).join(' ');
  return [line1, line2].filter(Boolean).join(', ');
}

export const toDateInput = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
