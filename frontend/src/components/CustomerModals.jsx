import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { Plus, Trash2 } from 'lucide-react';
import { Field, FormError, Input, Modal, Select, Textarea } from './ui';
import { AddressFields } from './business';
import { errorMessage, useLogMessageMutation, useSaveCustomerMutation, useSendMessageMutation } from '../lib/api';
import { todayInput } from '../lib/money';
import { CUSTOMER_STATUS, CUSTOMER_TYPES, PROVINCES, toDateInput } from '../lib/format';

const emptyAddress = { street: '', unit: '', city: '', province: '', postal: '' };

function fromCustomer(c, province) {
  return {
    type: c?.type || 'residential', status: c?.status || 'active', name: c?.name || '', contactName: c?.contactName || '',
    email: c?.email || '', phone: c?.phone || '', altPhone: c?.altPhone || '',
    billing: { ...emptyAddress, province, ...c?.billing },
    sites: (c?.sites || []).map((s) => ({ ...emptyAddress, label: '', accessNotes: '', ...s })),
    tags: (c?.tags || []).join(', '), source: c?.source || '', paymentTermsDays: c?.paymentTermsDays ?? '', notes: c?.notes || '',
    consent: c?.consent?.status || 'none', consentSource: c?.consent?.source || '', consentAt: toDateInput(c?.consent?.at), unsubscribed: !!c?.unsubscribedAt,
  };
}

export function CustomerModal({ customer, onClose, onSaved }) {
  const { org } = useSelector((s) => s.auth);
  const [save, { isLoading }] = useSaveCustomerMutation();
  const [f, setF] = useState(() => fromCustomer(customer, org?.province));
  const [first] = useState(f); // what the form opened with, to send only real changes to consent
  const [error, setError] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setSite = (i, v) => setF({ ...f, sites: f.sites.map((s, j) => (j === i ? v : s)) });
  const business = f.type !== 'residential';

  const submit = async (e, allowDuplicate = false) => {
    e?.preventDefault();
    setError(null);
    const { consent, consentSource, consentAt, unsubscribed, tags, paymentTermsDays, ...rest } = f;
    const consentChanged = ['consent', 'consentSource', 'consentAt'].some((k) => f[k] !== first[k]);
    try {
      const saved = await save({
        id: customer?.id, ...rest, allowDuplicate,
        tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
        paymentTermsDays: paymentTermsDays === '' ? undefined : Number(paymentTermsDays),
        sites: f.sites.filter((s) => ['label', 'street', 'unit', 'city', 'postal', 'accessNotes'].some((k) => s[k])),
        ...(consentChanged && { consent: { status: consent, source: consentSource, at: consentAt } }),
        ...(unsubscribed && { unsubscribed: true }),
        ...(first.unsubscribed && !unsubscribed && { resubscribe: true }),
      }).unwrap();
      toast.success(customer ? 'Customer saved' : 'Customer added');
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(err);
    }
  };
  const twin = error?.data?.details?.existingId;

  return (
    <Modal open onClose={onClose} title={customer ? `Edit ${customer.name}` : 'Add customer'} wide>
      <form onSubmit={submit} className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Type">
            <Select value={f.type} onChange={set('type')}>{Object.entries(CUSTOMER_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          </Field>
          <Field label="Status">
            <Select value={f.status} onChange={set('status')}>{Object.entries(CUSTOMER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
          </Field>
          <Field label={business ? 'Business name' : 'Full name'} required className={business ? '' : 'sm:col-span-2'}>
            <Input required data-autofocus maxLength={160} autoComplete={business ? 'organization' : 'name'} value={f.name} onChange={set('name')} />
          </Field>
          {business && <Field label="Contact person"><Input autoComplete="name" value={f.contactName} onChange={set('contactName')} /></Field>}
          <Field label="Email" hint="Invoices and reminders go here"><Input type="email" autoComplete="email" value={f.email} onChange={set('email')} /></Field>
          <Field label="Phone"><Input type="tel" autoComplete="tel" value={f.phone} onChange={set('phone')} /></Field>
        </div>

        <fieldset>
          <legend className="mb-3 font-display font-semibold">Billing address</legend>
          <AddressFields prefix="billing" value={f.billing} onChange={(billing) => setF({ ...f, billing })} provinces={PROVINCES} />
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-1 font-display font-semibold">Service locations</legend>
          {f.sites.map((s, i) => (
            <div key={s._id || i} className="rounded-xl bg-ink-950/50 p-4 ring-1 ring-white/5">
              <div className="mb-3 flex items-end gap-3">
                <Field label="Location name" className="flex-1"><Input placeholder="Main house, warehouse, unit 4…" value={s.label} onChange={(e) => setSite(i, { ...s, label: e.target.value })} /></Field>
                <button type="button" className="rounded-lg p-2.5 text-fog-400 hover:bg-pest-500/10 hover:text-pest-400" aria-label={`Remove location ${s.label || i + 1}`} onClick={() => setF({ ...f, sites: f.sites.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></button>
              </div>
              <AddressFields prefix={`section-site${i} shipping`} value={s} onChange={(v) => setSite(i, v)} provinces={PROVINCES} />
              <Field label="Access notes" className="mt-3"><Input placeholder="Gate code, dog in yard, ask for the manager" value={s.accessNotes} onChange={(e) => setSite(i, { ...s, accessNotes: e.target.value })} /></Field>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {f.sites.length === 0 && f.billing.street && (
              <button type="button" className="btn-ghost" onClick={() => setF({ ...f, sites: [{ ...f.billing, label: '', accessNotes: '' }] })}>Same as billing address</button>
            )}
            <button type="button" className="btn-ghost" onClick={() => setF({ ...f, sites: [...f.sites, { ...emptyAddress, province: org?.province, label: '', accessNotes: '' }] })}><Plus className="h-4 w-4" /> Add location</button>
          </div>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="mb-3 font-display font-semibold">Marketing email</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Consent" hint="Canadian anti-spam law (CASL). Invoices and appointment reminders do not need this.">
              <Select value={f.consent} onChange={(e) => setF({ ...f, consent: e.target.value, consentAt: e.target.value === first.consent ? first.consentAt : todayInput(), consentSource: e.target.value === first.consent ? first.consentSource : '' })}>
                <option value="none">None on file</option>
                <option value="implied">Implied: did business in the last 2 years</option>
                <option value="express">Express: they said yes</option>
              </Select>
            </Field>
            {f.consent !== 'none' && (
              <>
                <Field label={f.consent === 'implied' ? 'Date of last business' : 'Date given'} hint={f.consent === 'implied' ? 'Runs out two years later' : undefined}><Input type="date" max={todayInput()} value={f.consentAt} onChange={set('consentAt')} /></Field>
                <Field label="How was it given?" hint="Kept as your proof"><Input maxLength={200} placeholder="Signed work order, web form…" value={f.consentSource} onChange={set('consentSource')} /></Field>
              </>
            )}
          </div>
          <label className="flex items-center gap-2.5 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-sentry-500" checked={f.unsubscribed} onChange={(e) => setF({ ...f, unsubscribed: e.target.checked })} />
            Do not send this customer marketing email
          </label>
          {customer?.unsubscribedAt && !f.unsubscribed && <p className="text-xs text-amber-glow">This customer unsubscribed. Only turn this back on if they asked you to.</p>}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Tags" hint="Separate with commas" className="sm:col-span-2"><Input placeholder="restaurant, monthly" value={f.tags} onChange={set('tags')} /></Field>
          <Field label="Payment terms (days)" hint={`Company default: ${org?.billing?.termsDays ?? 14}`}><Input type="number" min="0" max="180" value={f.paymentTermsDays} onChange={set('paymentTermsDays')} /></Field>
        </div>
        <Field label="Notes" hint="Only your office sees these"><Textarea maxLength={4000} value={f.notes} onChange={set('notes')} /></Field>

        <FormError>
          {error && (
            <>{errorMessage(error)}.{' '}
            {twin && <><Link className="underline" to={`/app/customers/${twin}`} onClick={onClose}>Open {error.data.details.existingName}</Link> or <button type="button" className="underline" onClick={() => submit(null, true)}>save anyway</button></>}</>
          )}
        </FormError>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={isLoading}>{isLoading ? 'Saving…' : customer ? 'Save customer' : 'Add customer'}</button>
        </div>
      </form>
    </Modal>
  );
}

const QUICK = [
  ['On our way', 'Your technician is on the way', 'Hi NAME,\n\nYour technician is on the way and should arrive within the hour.\n\nPlease secure pets and clear the areas we are treating.'],
  ['Prepare for treatment', 'How to prepare for your treatment', 'Hi NAME,\n\nBefore your visit, please:\n\n- Clear items from under sinks and along baseboards\n- Store or cover food, dishes and utensils\n- Arrange for people and pets to be out during treatment\n\nReply to this email with any questions.'],
  ['Check in', 'How are things since our visit?', 'Hi NAME,\n\nWe wanted to check how things are since our last visit. Have you seen any new activity?\n\nReply to this email and we will take care of it.'],
];

export function ComposeModal({ customer, onClose }) {
  const [send, { isLoading, error }] = useSendMessageMutation();
  const [m, setM] = useState({ subject: '', body: '' });
  const name = (customer.contactName || (customer.type === 'residential' ? customer.name : '') || 'there').split(/\s+/)[0];
  const submit = async (e) => {
    e.preventDefault();
    try {
      const res = await send({ customerId: customer.id, ...m }).unwrap();
      if (res.status === 'sent') toast.success(`Sent to ${res.to}`);
      else if (res.status === 'simulated') toast('Saved. Not delivered: no mail server is connected.');
      else toast.error(`Not sent yet: ${res.error || 'it will be retried'}`);
      onClose();
    } catch { /* shown in the form */ }
  };
  return (
    <Modal open onClose={onClose} title={`Email ${customer.name}`} wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-fog-400">Start from</span>
          {QUICK.map(([l, subject, body]) => <button key={l} type="button" className="btn-ghost px-3 py-1.5" onClick={() => {
            const mine = m.body.trim() && !QUICK.some((q) => m.body === q[2].replace('NAME', name));
            if (!mine || window.confirm('Replace what you wrote?')) setM({ subject, body: body.replace('NAME', name) });
          }}>{l}</button>)}
        </div>
        <p className="text-sm text-fog-400 [overflow-wrap:anywhere]">To {customer.email}</p>
        <Field label="Subject" required><Input required data-autofocus maxLength={200} value={m.subject} onChange={(e) => setM({ ...m, subject: e.target.value })} /></Field>
        <Field label="Message" required hint="Your company name and contact details are added at the bottom"><Textarea required className="min-h-44" maxLength={10000} value={m.body} onChange={(e) => setM({ ...m, body: e.target.value })} /></Field>
        <FormError>{error && errorMessage(error)}</FormError>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={isLoading}>{isLoading ? 'Sending…' : 'Send email'}</button>
        </div>
      </form>
    </Modal>
  );
}

export function LogModal({ customer, onClose }) {
  const [log, { isLoading, error }] = useLogMessageMutation();
  const [m, setM] = useState({ channel: 'call', direction: 'outbound', body: '' });
  const submit = async (e) => {
    e.preventDefault();
    try {
      await log({ customerId: customer.id, ...m }).unwrap();
      toast.success('Added to the history');
      onClose();
    } catch { /* shown in the form */ }
  };
  return (
    <Modal open onClose={onClose} title={`Log contact with ${customer.name}`}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="What was it?">
            <Select value={m.channel} onChange={(e) => setM({ ...m, channel: e.target.value })}>
              <option value="call">Phone call</option><option value="sms">Text message</option><option value="email">Email (sent elsewhere)</option><option value="visit">In person</option><option value="note">Internal note</option>
            </Select>
          </Field>
          {m.channel !== 'note' && (
            <Field label="Who started it?">
              <Select value={m.direction} onChange={(e) => setM({ ...m, direction: e.target.value })}><option value="outbound">We did</option><option value="inbound">The customer</option></Select>
            </Field>
          )}
        </div>
        <Field label="What was said?" required><Textarea required data-autofocus maxLength={10000} value={m.body} onChange={(e) => setM({ ...m, body: e.target.value })} /></Field>
        <FormError>{error && errorMessage(error)}</FormError>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={isLoading}>Add to history</button>
        </div>
      </form>
    </Modal>
  );
}
