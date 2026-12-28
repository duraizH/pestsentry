import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import toast from 'react-hot-toast';
import { Plus, ReceiptText, Trash2 } from 'lucide-react';
import { Field, Input, Textarea, Toggle } from './ui';
import { MoneyInput } from './business';
import { errorMessage, useUpdateBillingMutation } from '../lib/api';
import { profileUpdated } from '../lib/authSlice';

export default function BillingSettings({ org, province }) {
  const dispatch = useDispatch();
  const [save, { isLoading }] = useUpdateBillingMutation();
  const [b, setB] = useState(null);
  useEffect(() => {
    if (!province || b) return; // once, so saving another section keeps what is typed here
    const x = org.billing || {};
    setB({
      chargeTax: x.chargeTax !== false, termsDays: x.termsDays ?? 14, invoicePrefix: x.invoicePrefix || 'INV',
      taxes: (x.taxes?.length ? x.taxes : province.taxes).map((t) => ({ name: t.name, rate: t.rate, number: t.number || '' })),
      paymentInstructions: x.paymentInstructions || '', footerNote: x.footerNote || '', services: (x.services || []).map((s) => ({ name: s.name, priceCents: s.priceCents })),
    });
  }, [org.billing, province, b]);
  useEffect(() => { if (b && window.location.hash === '#billing') document.getElementById('billing')?.scrollIntoView(); }, [!!b]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!b) return null;
  const set = (patch) => setB({ ...b, ...patch });
  const setRow = (k, n, patch) => set({ [k]: b[k].map((r, j) => (j === n ? { ...r, ...patch } : r)) });

  const submit = async (e) => {
    e.preventDefault();
    if (b.chargeTax && !b.taxes.length) {
      toast.error('Add a tax, or turn off Charge sales tax');
      return;
    }
    try {
      dispatch(profileUpdated(await save({ ...b, services: b.services.filter((s) => s.name) }).unwrap()));
      toast.success('Billing settings saved');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  return (
    <section id="billing" className="card scroll-mt-6 p-6">
      <h2 className="mb-5 flex items-center gap-2 font-display font-semibold"><ReceiptText className="h-4 w-4 text-sentry-400" /> Invoices and tax</h2>
      <form onSubmit={submit} className="space-y-6">
        <Toggle label="Charge sales tax" description="Turn off if you are not registered for GST/HST." checked={b.chargeTax} onChange={(chargeTax) => set({ chargeTax })} />
        {b.chargeTax && (
          <div className="space-y-3">
            {b.taxes.map((t, n) => (
              <div key={n} className="grid grid-cols-[1fr_1fr_auto] gap-3 sm:grid-cols-[120px_120px_1fr_auto]">
                <Field label="Tax"><Input required maxLength={20} value={t.name} onChange={(e) => setRow('taxes', n, { name: e.target.value })} /></Field>
                <Field label="Rate %"><Input required type="number" min="0" max="30" step="0.001" value={t.rate} onChange={(e) => setRow('taxes', n, { rate: e.target.value === '' ? '' : Number(e.target.value) })} /></Field>
                <Field label="Registration number" className="order-last col-span-3 sm:order-none sm:col-span-1"><Input placeholder="123456789 RT0001" maxLength={40} value={t.number} onChange={(e) => setRow('taxes', n, { number: e.target.value })} /></Field>
                <button type="button" aria-label={`Remove ${t.name}`} className="mt-6 self-start p-2.5 text-fog-400 hover:text-pest-400" onClick={() => set({ taxes: b.taxes.filter((_, j) => j !== n) })}><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            {b.taxes.length < 4 && <button type="button" className="btn-ghost" onClick={() => set({ taxes: [...b.taxes, { name: 'PST', rate: 0, number: '' }] })}><Plus className="h-4 w-4" /> Add a tax</button>}
            <p className="text-xs text-fog-400">Jobs in another province use that province&apos;s GST/HST rate.{['BC', 'SK', 'MB'].includes(province.code) && ' Provincial sales tax is not added for you: ask your accountant whether your services need it, then add it here.'}</p>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Days to pay"><Input type="number" required min="0" max="180" value={b.termsDays} onChange={(e) => set({ termsDays: e.target.value === '' ? '' : Number(e.target.value) })} /></Field>
          <Field label="Invoice number starts with" hint={`Next ones look like ${b.invoicePrefix || 'INV'}-00012`}><Input required maxLength={8} pattern="[A-Za-z0-9\-]+" value={b.invoicePrefix} onChange={(e) => set({ invoicePrefix: e.target.value })} /></Field>
          <Field label="How customers pay you" hint="Printed on every invoice"><Textarea className="min-h-20" maxLength={1000} placeholder="Interac e-Transfer to billing@yourcompany.ca. Cheques payable to…" value={b.paymentInstructions} onChange={(e) => set({ paymentInstructions: e.target.value })} /></Field>
          <Field label="Standard note" hint="Guarantee, late fees, thank-you"><Textarea className="min-h-20" maxLength={1000} value={b.footerNote} onChange={(e) => set({ footerNote: e.target.value })} /></Field>
        </div>
        <div>
          <h3 className="mb-1 text-sm font-medium">Price list</h3>
          <p className="mb-3 text-xs text-fog-400">Pick these while writing an invoice and the price fills in.</p>
          <div className="space-y-2">
            {b.services.map((s, n) => (
              <div key={n} className="grid grid-cols-[1fr_130px_auto] gap-2">
                <Input aria-label="Service name" placeholder="Bed bug treatment, 1 bedroom" maxLength={160} value={s.name} onChange={(e) => setRow('services', n, { name: e.target.value })} />
                <MoneyInput aria-label={`Price of ${s.name || 'service'}`} cents={s.priceCents} onChange={(priceCents) => setRow('services', n, { priceCents })} />
                <button type="button" aria-label={`Remove ${s.name || 'service'}`} className="p-2.5 text-fog-400 hover:text-pest-400" onClick={() => set({ services: b.services.filter((_, j) => j !== n) })}><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
          {b.services.length < 50 && <button type="button" className="btn-ghost mt-2" onClick={() => set({ services: [...b.services, { name: '', priceCents: 0 }] })}><Plus className="h-4 w-4" /> Add service</button>}
        </div>
        <button className="btn-primary" disabled={isLoading}>Save billing settings</button>
      </form>
    </section>
  );
}
