import { useEffect, useMemo, useState, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import {
  AlertTriangle, ArrowLeft, ArrowRight, Camera, Check, Crosshair, FlaskConical, Lock, MapPin, Plus, Save, ShieldCheck, Trash2, X,
} from 'lucide-react';
import { BugSpinner, Field, Input, Modal, Select, Textarea } from '../components/ui';
import { CustomerPicker } from '../components/business';
import SignaturePad from '../components/SignaturePad';
import { errorMessage, useProductsQuery, useRecordQuery, useSaveRecordMutation } from '../lib/api';
import { todayInput } from '../lib/money';
import { COMMON_PESTS, METHODS, NON_CHEMICAL, SERVICE_TYPES, UNITS, VISIT_TYPES, toDateInput } from '../lib/format';

const STEPS = [
  { id: 'site', label: 'Site', icon: MapPin },
  { id: 'inspect', label: 'Inspection', icon: Crosshair },
  { id: 'treat', label: 'Treatment', icon: FlaskConical },
  { id: 'aftercare', label: 'Aftercare', icon: ShieldCheck },
  { id: 'signoff', label: 'Photos & sign-off', icon: Camera },
];

const now = new Date();
const blankApp = () => ({ productId: '', productName: '', pcpNumber: '', activeIngredient: '', amount: '', unit: 'g', concentration: '', method: '', locations: '', areaTreated: '' });

function emptyForm(province) {
  return {
    customerId: '',
    serviceType: 'residential',
    premisesDescription: '',
    site: { street: '', unit: '', city: '', province: province || 'ON', postal: '', lat: '', lng: '' },
    customer: { name: '', phone: '', email: '' },
    service: {
      date: todayInput(),
      startTime: now.toTimeString().slice(0, 5),
      endTime: '',
      visitType: 'initial',
      targetPests: [],
      activityLevel: 'moderate',
      observations: '',
      conduciveConditions: '',
    },
    applications: [blankApp()],
    nonChemical: [],
    customerPrecautions: { reentryInterval: '', instructions: '' },
    followUp: { required: false, date: '', notes: '' },
    notes: '',
  };
}

function fromRecord(r) {
  const f = emptyForm(r.site?.province);
  return {
    ...f,
    customerId: r.customerId || '',
    serviceType: r.serviceType || f.serviceType,
    premisesDescription: r.premisesDescription || '',
    site: { ...f.site, ...r.site, lat: r.site?.lat ?? '', lng: r.site?.lng ?? '' },
    customer: { ...f.customer, ...r.customer },
    service: { ...f.service, ...r.service, date: toDateInput(r.service?.date), targetPests: r.service?.targetPests || [] },
    applications: (r.applications || []).map((a) => ({ ...blankApp(), ...a, productId: a.productId || '', amount: a.amount ?? '' })),
    nonChemical: r.nonChemical || [],
    customerPrecautions: { ...f.customerPrecautions, ...r.customerPrecautions },
    followUp: { ...f.followUp, ...r.followUp, date: toDateInput(r.followUp?.date) },
    notes: r.notes || '',
  };
}

/** Quick client-side preview of the server's province check (the server is authoritative). */
function liveChecklist(form, user, org) {
  const apps = form.applications.filter((a) => a.productName || a.productId);
  // With no products, the per-product rows only pass if a non-chemical measure was recorded.
  const everyApp = (fn) => (apps.length ? apps.every(fn) : form.nonChemical.length > 0);
  return [
    ['Street address & city', !!(form.site.street && form.site.city)],
    ['Date & start time', !!(form.service.date && form.service.startTime)],
    ['Target pest', form.service.targetPests.length > 0],
    ['Product or non-chemical measure', apps.length > 0 || form.nonChemical.length > 0],
    ['PCP numbers on every product', everyApp((a) => a.pcpNumber)],
    ['Amount, method & placement on every product', everyApp((a) => a.amount !== '' && a.unit && a.method && a.locations)],
    ['Your licence number (profile)', !!user?.licenceNumber],
    ['Operator licence number (company)', !!org?.operatorLicenceNumber],
  ];
}

function Chip({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 text-sm transition ${active ? 'bg-sentry-400/15 text-sentry-300 ring-1 ring-sentry-400/40' : 'bg-white/[0.04] text-fog-300 ring-1 ring-white/10 hover:bg-white/[0.08]'}`}
    >
      {active && <Check className="mr-1 inline h-3.5 w-3.5" />}
      {children}
    </button>
  );
}

export default function RecordForm() {
  const { id } = useParams();
  const editing = !!id;
  const navigate = useNavigate();
  const { user, org } = useSelector((s) => s.auth);
  const { data: record, isLoading: loadingRecord } = useRecordQuery(id, { skip: !editing });
  const { data: products } = useProductsQuery();
  const [save, { isLoading: saving }] = useSaveRecordMutation();

  const [step, setStep] = useState(0);
  const filled = useRef(null); // address taken from a customer, so it can be replaced by the next one
  const [form, setForm] = useState(() => emptyForm(org?.province));
  const [files, setFiles] = useState([]);
  const [removePhotos, setRemovePhotos] = useState([]);
  const [signature, setSignature] = useState({ name: '', image: null });
  const [customPest, setCustomPest] = useState('');
  const [missing, setMissing] = useState(null);
  const [amendOpen, setAmendOpen] = useState(false);
  const [amendReason, setAmendReason] = useState('');
  const [loaded, setLoaded] = useState(!editing);

  useEffect(() => {
    if (record && !loaded) {
      setForm(fromRecord(record));
      setSignature({ name: record.signature?.name || record.customer?.name || '', image: null });
      setLoaded(true);
    }
  }, [record, loaded]);

  const previews = useMemo(() => files.map((f) => ({ f, url: URL.createObjectURL(f) })), [files]);
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);

  if (editing && (loadingRecord || !loaded)) return <BugSpinner label="Loading record" />;
  const locked = record?.status === 'completed';
  if (record?.status === 'void') return <p className="text-fog-400">Voided records cannot be edited.</p>;

  const set = (path, value) =>
    setForm((f) => {
      const next = structuredClone(f);
      const keys = path.split('.');
      let o = next;
      keys.slice(0, -1).forEach((k) => (o = o[k]));
      o[keys.at(-1)] = value;
      return next;
    });
  const bind = (path) => ({
    value: path.split('.').reduce((o, k) => o?.[k], form) ?? '',
    onChange: (e) => set(path, e.target.value),
  });

  const togglePest = (p) =>
    set('service.targetPests', form.service.targetPests.includes(p) ? form.service.targetPests.filter((x) => x !== p) : [...form.service.targetPests, p]);
  const toggleNonChem = (m) => set('nonChemical', form.nonChemical.includes(m) ? form.nonChemical.filter((x) => x !== m) : [...form.nonChemical, m]);

  const setApp = (i, patch) => setForm((f) => ({ ...f, applications: f.applications.map((a, j) => (j === i ? { ...a, ...patch } : a)) }));
  const pickProduct = (i, pid) => {
    if (!pid) return setApp(i, { productId: '' });
    const p = products?.items.find((x) => x.id === pid);
    setApp(i, { productId: pid, productName: p.name, pcpNumber: p.pcpNumber || '', activeIngredient: p.activeIngredient || '', unit: p.defaultUnit || 'g' });
  };

  const pickCustomer = (c) => {
    const site = c.sites?.[0] || c.billing || {};
    const previous = filled.current;
    filled.current = site.street || null;
    setForm((f) => ({
      ...f,
      customerId: c.id,
      customer: { name: c.name, phone: c.phone || '', email: c.email || '' },
      // Never overwrite an address the technician already typed.
      site: f.site.street && f.site.street !== previous ? f.site : { ...f.site, street: site.street || '', unit: site.unit || '', city: site.city || '', province: site.province || f.site.province, postal: site.postal || '' },
    }));
  };

  const locate = () => {
    if (!navigator.geolocation) return toast.error('Location is not available on this device');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        set('site.lat', +pos.coords.latitude.toFixed(6));
        set('site.lng', +pos.coords.longitude.toFixed(6));
        toast.success('Location captured');
      },
      (err) => toast.error(err.message),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const buildBody = (complete, reason) => {
    const data = {
      ...form,
      applications: form.applications
        .filter((a) => a.productName || a.productId)
        .map((a) => ({ ...a, amount: a.amount === '' ? undefined : Number(a.amount) })),
      ...(signature.image ? { signature } : {}),
      ...(removePhotos.length ? { removePhotos } : {}),
      ...(complete ? { complete: true } : {}),
      ...(reason ? { amendmentReason: reason } : {}),
    };
    if (!data.followUp.required) data.followUp = { required: false };
    const body = new FormData();
    body.append('data', JSON.stringify(data));
    files.forEach((f) => body.append('photos', f));
    return body;
  };

  const submit = async ({ complete = false, reason } = {}) => {
    if (locked && !reason) return setAmendOpen(true);
    setMissing(null);
    try {
      const res = await save({ id, body: buildBody(complete, reason) }).unwrap();
      toast.success(complete ? `${res.jobNumber} completed and locked` : locked ? 'Amendment saved' : 'Draft saved');
      navigate(`/app/records/${res.id}`);
    } catch (err) {
      if (err.status === 422 && err.data?.details?.missing) {
        setMissing(err.data.details.missing);
        toast.error('A few required details are missing');
      } else toast.error(errorMessage(err));
    }
  };

  const checklist = liveChecklist(form, user, org);
  const ready = checklist.every(([, ok]) => ok);
  const existingPhotos = (record?.photos || []).filter((p) => !removePhotos.includes(p.path));

  return (
    <div className="animate-fade-up pb-28">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <Link to={editing ? `/app/records/${id}` : '/app/records'} className="mb-2 inline-flex items-center gap-1 text-sm text-fog-400 hover:text-fog-100">
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
            {editing ? (locked ? `Amend ${record.jobNumber}` : `Edit ${record.jobNumber}`) : 'New service record'}
          </h1>
        </div>
        {locked && <span className="chip bg-amber-glow/10 text-amber-glow ring-1 ring-amber-glow/25"><Lock className="h-3 w-3" /> Locked: changes are logged</span>}
      </div>

      {/* stepper */}
      <ol className="mb-6 grid grid-cols-5 gap-2">
        {STEPS.map((s, i) => (
          <li key={s.id}>
            <button type="button" onClick={() => setStep(i)} className="group w-full text-left">
              <div className={`h-1 rounded-full transition ${i <= step ? 'bg-sentry-400' : 'bg-white/10'}`} />
              <div className={`mt-2 hidden items-center gap-1.5 text-xs sm:flex ${i === step ? 'text-sentry-300' : 'text-fog-400 group-hover:text-fog-200'}`}>
                <s.icon className="h-3.5 w-3.5" /> {s.label}
              </div>
            </button>
          </li>
        ))}
      </ol>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="card p-5 sm:p-7">
          {step === 0 && (
            <div className="space-y-5">
              <h2 className="font-display text-lg font-semibold">Where was the work done?</h2>
              {form.customerId ? (
                <div className="flex items-center justify-between gap-3 rounded-xl bg-sentry-400/10 px-4 py-3 text-sm">
                  <span>Linked to customer <strong className="font-medium">{form.customer.name || 'on file'}</strong></span>
                  <button type="button" className="text-sentry-300 underline" onClick={() => set('customerId', '')}>Unlink</button>
                </div>
              ) : <CustomerPicker label="Existing customer (optional, fills in the details)" onPick={pickCustomer} />}
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Property type">
                  <Select {...bind('serviceType')}>
                    {Object.entries(SERVICE_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </Select>
                </Field>
                <Field label="Premises description" hint="e.g. 3-storey walk-up, basement unit">
                  <Input {...bind('premisesDescription')} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
                <Field label="Street address" required><Input autoComplete="street-address" {...bind('site.street')} /></Field>
                <Field label="Unit"><Input {...bind('site.unit')} /></Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="City" required><Input {...bind('site.city')} /></Field>
                <Field label="Province" required>
                  <Select {...bind('site.province')}>
                    {['ON', 'BC', 'AB', 'SK', 'MB', 'QC', 'NB', 'NS', 'PE', 'NL', 'YT', 'NT', 'NU'].map((p) => <option key={p}>{p}</option>)}
                  </Select>
                </Field>
                <Field label="Postal code"><Input className="uppercase" {...bind('site.postal')} /></Field>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" onClick={locate} className="btn-ghost"><Crosshair className="h-4 w-4" /> Capture GPS location</button>
                {form.site.lat !== '' && <span className="font-mono text-xs text-sentry-300">{form.site.lat}, {form.site.lng}</span>}
              </div>
              <div className="border-t border-white/5 pt-5">
                <h3 className="mb-3 text-sm font-semibold text-fog-200">Customer / occupant</h3>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Name"><Input {...bind('customer.name')} /></Field>
                  <Field label="Phone"><Input type="tel" {...bind('customer.phone')} /></Field>
                  <Field label="Email"><Input type="email" {...bind('customer.email')} /></Field>
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <h2 className="font-display text-lg font-semibold">What did you find?</h2>
              <div className="grid gap-4 sm:grid-cols-4">
                <Field label="Date" required className="sm:col-span-2"><Input type="date" {...bind('service.date')} /></Field>
                <Field label="Start" required><Input type="time" {...bind('service.startTime')} /></Field>
                <Field label="Finish"><Input type="time" {...bind('service.endTime')} /></Field>
              </div>
              <Field label="Visit type">
                <Select {...bind('service.visitType')}>
                  {Object.entries(VISIT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </Field>
              <div>
                <span className="field-label">Target pests <span className="text-sentry-400">*</span></span>
                <div className="flex flex-wrap gap-2">
                  {[...new Set([...COMMON_PESTS, ...form.service.targetPests])].map((p) => (
                    <Chip key={p} active={form.service.targetPests.includes(p)} onClick={() => togglePest(p)}>{p}</Chip>
                  ))}
                </div>
                <div className="mt-3 flex gap-2">
                  <Input placeholder="Other pest…" value={customPest} onChange={(e) => setCustomPest(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (customPest.trim()) { togglePest(customPest.trim()); setCustomPest(''); } } }} />
                  <button type="button" className="btn-ghost" onClick={() => { if (customPest.trim()) { togglePest(customPest.trim()); setCustomPest(''); } }}>Add</button>
                </div>
              </div>
              <div>
                <span className="field-label">Activity level</span>
                <div className="grid grid-cols-4 gap-2">
                  {[['none', 'None', 'bg-sentry-400'], ['low', 'Low', 'bg-lime-glow'], ['moderate', 'Moderate', 'bg-amber-glow'], ['heavy', 'Heavy', 'bg-pest-500']].map(([k, l, c]) => (
                    <button key={k} type="button" onClick={() => set('service.activityLevel', k)}
                      className={`rounded-xl px-3 py-2.5 text-sm ring-1 transition ${form.service.activityLevel === k ? 'bg-white/10 ring-white/30' : 'ring-white/10 hover:bg-white/5'}`}>
                      <span className={`mr-2 inline-block h-2 w-2 rounded-full ${c}`} />{l}
                    </button>
                  ))}
                </div>
              </div>
              <Field label="Inspection findings" hint="Where activity was seen, evidence, harbourage">
                <Textarea maxLength={2000} {...bind('service.observations')} />
              </Field>
              <Field label="Conducive conditions" hint="Moisture, clutter, food sources, entry points">
                <Textarea maxLength={1000} className="min-h-20" {...bind('service.conduciveConditions')} />
              </Field>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-semibold">What did you apply, and where?</h2>
                {!products?.items.length && <Link to="/app/products" className="text-xs text-sentry-400 hover:underline">Set up product catalogue →</Link>}
              </div>
              {form.applications.map((a, i) => (
                <div key={i} className="rounded-2xl border border-white/10 bg-ink-950/40 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="mono-label">Product {i + 1}</span>
                    <button type="button" onClick={() => setForm((f) => ({ ...f, applications: f.applications.filter((_, j) => j !== i) }))}
                      className="rounded-lg p-1.5 text-fog-400 hover:bg-pest-500/10 hover:text-pest-400" aria-label="Remove product">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="From catalogue">
                      <Select value={a.productId} onChange={(e) => pickProduct(i, e.target.value)}>
                        <option value="">Type it in manually</option>
                        {products?.items.map((p) => <option key={p.id} value={p.id}>{p.name}{p.pcpNumber ? ` · PCP ${p.pcpNumber}` : ''}</option>)}
                      </Select>
                    </Field>
                    <Field label="Product name" required><Input disabled={!!a.productId} value={a.productName} onChange={(e) => setApp(i, { productName: e.target.value })} /></Field>
                    <Field label="PCP registration no." required hint="On the label: “Reg. No.”">
                      <Input inputMode="numeric" disabled={!!a.productId && !!a.pcpNumber} value={a.pcpNumber} onChange={(e) => setApp(i, { pcpNumber: e.target.value })} />
                    </Field>
                    <Field label="Active ingredient"><Input disabled={!!a.productId && !!a.activeIngredient} value={a.activeIngredient} onChange={(e) => setApp(i, { activeIngredient: e.target.value })} /></Field>
                    <div className="grid grid-cols-[1fr_110px] gap-3">
                      <Field label="Amount applied" required><Input type="number" step="any" min="0" inputMode="decimal" value={a.amount} onChange={(e) => setApp(i, { amount: e.target.value })} /></Field>
                      <Field label="Unit" required>
                        <Select value={a.unit} onChange={(e) => setApp(i, { unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</Select>
                      </Field>
                    </div>
                    <Field label="Dilution / concentration"><Input placeholder="e.g. 0.05% or 10 mL/L" value={a.concentration} onChange={(e) => setApp(i, { concentration: e.target.value })} /></Field>
                    <Field label="Method" required>
                      <Input list="methods" value={a.method} onChange={(e) => setApp(i, { method: e.target.value })} />
                    </Field>
                    <Field label="Area treated"><Input placeholder="e.g. 40 m²" value={a.areaTreated} onChange={(e) => setApp(i, { areaTreated: e.target.value })} /></Field>
                  </div>
                  <Field label="Where it was placed" required hint="Every location: rooms, fixtures, station numbers" className="mt-3">
                    <Textarea className="min-h-16" maxLength={600} value={a.locations} onChange={(e) => setApp(i, { locations: e.target.value })} />
                  </Field>
                </div>
              ))}
              <datalist id="methods">{METHODS.map((m) => <option key={m} value={m} />)}</datalist>
              <button type="button" className="btn-ghost" onClick={() => setForm((f) => ({ ...f, applications: [...f.applications, blankApp()] }))}>
                <Plus className="h-4 w-4" /> Add another product
              </button>
              <div className="border-t border-white/5 pt-5">
                <span className="field-label">Non-chemical measures</span>
                <div className="flex flex-wrap gap-2">
                  {NON_CHEMICAL.map((m) => <Chip key={m} active={form.nonChemical.includes(m)} onClick={() => toggleNonChem(m)}>{m}</Chip>)}
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <h2 className="font-display text-lg font-semibold">What does the customer need to know?</h2>
              <Field label="Re-entry interval" hint="As stated on the product label, e.g. “until surfaces are dry, about 4 hours”">
                <Input {...bind('customerPrecautions.reentryInterval')} />
              </Field>
              <Field label="Precautions & instructions given" hint="Pets, children, food prep surfaces, ventilation, cleaning">
                <Textarea maxLength={1000} {...bind('customerPrecautions.instructions')} />
              </Field>
              <div className="rounded-2xl border border-white/10 bg-ink-950/40 p-4">
                <label className="flex items-center gap-3 text-sm">
                  <input type="checkbox" className="h-4 w-4 accent-emerald-400" checked={form.followUp.required} onChange={(e) => set('followUp.required', e.target.checked)} />
                  Follow-up visit needed
                </label>
                {form.followUp.required && (
                  <div className="mt-4 grid gap-3 sm:grid-cols-[180px_1fr]">
                    <Field label="Follow-up date"><Input type="date" {...bind('followUp.date')} /></Field>
                    <Field label="Follow-up notes"><Input {...bind('followUp.notes')} /></Field>
                  </div>
                )}
              </div>
              <Field label="Internal notes" hint="Shown on the report. Keep it factual.">
                <Textarea maxLength={2000} className="min-h-20" {...bind('notes')} />
              </Field>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-semibold">Photos</h2>
                <p className="mt-1 text-sm text-fog-400">Activity, harbourage, placements. Up to 12 per record, 8 MB each.</p>
                <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
                  {existingPhotos.map((p) => (
                    <div key={p.path} className="group relative aspect-square overflow-hidden rounded-xl ring-1 ring-white/10">
                      <img src={p.url} alt="" className="h-full w-full object-cover" />
                      {!locked && (
                        <button type="button" onClick={() => setRemovePhotos((r) => [...r, p.path])} className="absolute top-1.5 right-1.5 rounded-full bg-black/70 p-1 text-white opacity-0 transition group-hover:opacity-100" aria-label="Remove photo">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  {previews.map(({ f, url }) => (
                    <div key={url} className="group relative aspect-square overflow-hidden rounded-xl ring-2 ring-sentry-400/40">
                      <img src={url} alt="" className="h-full w-full object-cover" />
                      <button type="button" onClick={() => setFiles((fs) => fs.filter((x) => x !== f))} className="absolute top-1.5 right-1.5 rounded-full bg-black/70 p-1 text-white" aria-label="Remove photo">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  <label className="grid aspect-square cursor-pointer place-items-center rounded-xl border border-dashed border-white/15 text-fog-400 transition hover:border-sentry-400/50 hover:text-sentry-300">
                    <div className="text-center text-xs"><Camera className="mx-auto mb-1 h-5 w-5" />Add photo</div>
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" capture="environment" multiple className="hidden"
                      onChange={(e) => { setFiles((fs) => [...fs, ...Array.from(e.target.files)].slice(0, 8)); e.target.value = ''; }} />
                  </label>
                </div>
              </div>
              <div className="border-t border-white/5 pt-5">
                <h2 className="font-display text-lg font-semibold">Customer acknowledgement</h2>
                {record?.signature?.signedAt && !signature.image && (
                  <p className="mt-1 text-sm text-sentry-300">Signed by {record.signature.name || 'customer'}. Sign again below only to replace it.</p>
                )}
                <Field label="Name of person signing" className="mt-3 mb-3">
                  <Input value={signature.name} onChange={(e) => setSignature((s) => ({ ...s, name: e.target.value }))} placeholder={form.customer.name} />
                </Field>
                <SignaturePad onChange={(image) => setSignature((s) => ({ ...s, image }))} />
              </div>
            </div>
          )}
        </div>

        {/* compliance sidebar */}
        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <div className="card p-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="mono-label">Province check · {form.site.province}</span>
              {ready ? <ShieldCheck className="h-4 w-4 text-sentry-400" /> : <AlertTriangle className="h-4 w-4 text-amber-glow" />}
            </div>
            <ul className="space-y-2">
              {checklist.map(([label, ok]) => (
                <li key={label} className="flex items-start gap-2 text-sm">
                  <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full ${ok ? 'bg-sentry-400/20 text-sentry-300' : 'bg-white/5 text-fog-400'}`}>
                    {ok ? <Check className="h-3 w-3" /> : <span className="h-1 w-1 rounded-full bg-current" />}
                  </span>
                  <span className={ok ? 'text-fog-200' : 'text-fog-400'}>{label}</span>
                </li>
              ))}
            </ul>
            {(!user?.licenceNumber || !org?.operatorLicenceNumber) && (
              <Link to="/app/settings" className="mt-3 block text-xs text-sentry-400 hover:underline">Add licence numbers in Settings →</Link>
            )}
          </div>
          {missing && (
            <div className="card border-pest-500/30 p-5">
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-pest-400"><AlertTriangle className="h-4 w-4" /> Required before completing</div>
              <ul className="list-disc space-y-1 pl-5 text-sm text-fog-300">
                {missing.map((m) => <li key={m.path}>{m.label}</li>)}
              </ul>
            </div>
          )}
        </aside>
      </div>

      {/* action bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-white/5 bg-ink-900/90 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-8">
          <button type="button" className="btn-ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>
            <ArrowLeft className="h-4 w-4" /> <span className="hidden sm:inline">Back</span>
          </button>
          <div className="flex gap-2">
            <button type="button" className="btn-ghost" disabled={saving} onClick={() => submit()}>
              <Save className="h-4 w-4" /> {locked ? 'Save amendment' : 'Save draft'}
            </button>
            {step < STEPS.length - 1 ? (
              <button type="button" className="btn-primary" onClick={() => setStep(step + 1)}>
                Next <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              !locked && (
                <button type="button" className="btn-primary" disabled={saving} onClick={() => submit({ complete: true })}>
                  <Lock className="h-4 w-4" /> {saving ? 'Saving…' : 'Complete & lock'}
                </button>
              )
            )}
          </div>
        </div>
      </div>

      <Modal
        open={amendOpen}
        onClose={() => setAmendOpen(false)}
        title="Reason for amendment"
        footer={
          <>
            <button className="btn-ghost" onClick={() => setAmendOpen(false)}>Cancel</button>
            <button className="btn-primary" disabled={amendReason.trim().length < 3 || saving}
              onClick={() => { setAmendOpen(false); submit({ reason: amendReason.trim() }); }}>
              Save amendment
            </button>
          </>
        }
      >
        <p className="mb-3 text-sm text-fog-400">This record is completed and locked. Your change and its reason are added to the record's history.</p>
        <Textarea data-autofocus maxLength={500} value={amendReason} onChange={(e) => setAmendReason(e.target.value)} placeholder="e.g. Corrected amount applied in the kitchen" />
      </Modal>
    </div>
  );
}
