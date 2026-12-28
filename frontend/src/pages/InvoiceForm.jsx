import { useEffect, useId, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { Plus, Trash2, TriangleAlert } from 'lucide-react';
import { BugSpinner, Field, Input, Select, Textarea } from '../components/ui';
import { BackLink, CustomerPicker, MoneyInput } from '../components/business';
import { CustomerModal } from '../components/CustomerModals';
import { errorMessage, useCustomerFromRecordMutation, useInvoiceQuery, useNewInvoiceQuery, useSaveInvoiceMutation } from '../lib/api';
import { fmtAddress, toDateInput } from '../lib/format';
import { addDaysInput, computeTotals, lineCents, money } from '../lib/money';

const blankLine = () => ({ description: '', quantity: 1, unitCents: 0, taxable: true });

function toForm(src) {
  return {
    recordId: src.recordId, issueDate: toDateInput(src.issueDate), dueDate: toDateInput(src.dueDate), serviceAddress: src.serviceAddress || '', province: src.province,
    items: src.items.map(({ description, quantity, unitCents, taxable }) => ({ description, quantity, unitCents, taxable })),
    discount: { type: src.discount?.type || 'none', value: src.discount?.value || 0 },
    taxes: src.taxes.map(({ name, rate, number }) => ({ name, rate, number: number || '' })),
    notes: src.notes || '', paymentInstructions: src.paymentInstructions || '',
  };
}

export default function InvoiceForm() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { org } = useSelector((s) => s.auth);
  const recordId = params.get('record');
  const [customerId, setCustomerId] = useState(params.get('customer') || '');
  const [linking, setLinking] = useState(!!recordId && !id);
  const [linkError, setLinkError] = useState(null);
  const [link] = useCustomerFromRecordMutation();

  // Starting from a job: make sure its customer exists before filling the form in.
  useEffect(() => {
    if (!recordId || id) return;
    link(recordId).unwrap().catch(setLinkError).finally(() => setLinking(false));
  }, [recordId, id, link]);

  const existing = useInvoiceQuery(id, { skip: !id });
  const jobId = recordId || existing.data?.recordId;
  const fresh = useNewInvoiceQuery({ ...(jobId ? { record: jobId } : {}), ...(customerId ? { customer: customerId } : {}) }, { skip: linking || (!!id && !customerId), refetchOnMountOrArgChange: true });
  const [save, { isLoading: saving }] = useSaveInvoiceMutation();
  const [form, setForm] = useState(null);
  const [customer, setCustomer] = useState(null);
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);
  const filledFor = useRef(undefined); // customer the terms, address and tax came from
  const listId = useId();

  // After a line is added or removed, or a customer picked, put focus where the work continues.
  const focusNext = useRef(null);
  useEffect(() => {
    if (!focusNext.current) return;
    const el = document.querySelector(focusNext.current);
    if (el) { focusNext.current = null; el.focus(); }
  });

  useEffect(() => {
    if (id && existing.data && !form) {
      setForm(toForm(existing.data));
      filledFor.current = existing.data.customerId;
      setCustomer({ id: existing.data.customerId, name: existing.data.billTo.name, email: existing.data.billTo.email });
    }
  }, [id, existing.data, form]);

  useEffect(() => {
    if ((id && !customerId) || !fresh.data || fresh.isFetching) return;
    const next = toForm(fresh.data);
    const forId = fresh.data.customer?.id || null;
    setCustomer(fresh.data.customer);
    if (filledFor.current === forId) return;
    const first = filledFor.current === undefined;
    filledFor.current = forId;
    // Another customer brings their own terms, address and tax. Everything else typed so far stays.
    setForm((f) => (first || !f ? next : {
      ...f, dueDate: addDaysInput(f.issueDate, fresh.data.termsDays), serviceAddress: next.serviceAddress, province: next.province,
      taxes: next.province === f.province ? f.taxes : next.taxes,
    }));
  }, [id, customerId, fresh.data, fresh.isFetching]);

  if (existing.error) return <p role="alert" className="text-pest-400">{errorMessage(existing.error)}</p>;
  if (id && existing.data && existing.data.status !== 'draft') return <Navigate to={`/app/invoices/${id}`} replace />;
  if (fresh.error) return <p role="alert" className="text-pest-400">{errorMessage(fresh.error)}</p>;
  if (!form) return <BugSpinner label="Preparing invoice" />;

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setItem = (n, patch) => set({ items: form.items.map((i, j) => (j === n ? { ...i, ...patch } : i)) });
  const t = computeTotals(form);
  const services = org?.billing?.services || [];
  const terms = Math.round((new Date(form.dueDate) - new Date(form.issueDate)) / 86400000);

  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    if (!customer) return setError('Choose a customer first');
    try {
      const inv = await save({ id, customerId: customer.id, ...form,
        discount: { ...form.discount, value: Number(form.discount.value) || 0 },
        // Left empty with no company default: use whatever is in Settings when it is sent.
        paymentInstructions: form.paymentInstructions || (org?.billing?.paymentInstructions ? '' : undefined),
        items: form.items.map((i) => ({ ...i, quantity: Number(i.quantity) || 0 })) }).unwrap();
      toast.success('Draft saved');
      return navigate(`/app/invoices/${inv.id}`, { replace: true });
    } catch (err) {
      return setError(errorMessage(err));
    }
  };

  return (
    <>
    <form onSubmit={submit}>
      <BackLink to={id ? `/app/invoices/${id}` : '/app/invoices'}>{id ? 'Back to invoice' : 'Invoices'}</BackLink>
      <h1 className="mb-6 font-display text-2xl font-semibold tracking-tight sm:text-3xl">{id ? 'Edit draft invoice' : 'New invoice'}</h1>

      {linkError && <p role="alert" className="mb-4 rounded-xl bg-amber-glow/10 p-3 text-sm text-amber-glow">{errorMessage(linkError)}. Choose the customer below.</p>}
      {!id && fresh.data?.existing && (
        <p className="mb-4 flex items-center gap-2 rounded-xl bg-amber-glow/10 p-3 text-sm text-amber-glow">
          <TriangleAlert aria-hidden className="h-4 w-4 shrink-0" /> <span>This job already has an invoice: <Link className="underline" to={`/app/invoices/${fresh.data.existing.id}`}>{fresh.data.existing.number || 'draft'}</Link></span>
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0 space-y-6">
          <section className="card p-5 sm:p-6">
            {customer ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <div className="text-sm text-fog-400">Bill to</div>
                  <div className="font-medium">{customer.name}</div>
                  <div className={`text-sm ${customer.email ? 'text-fog-400' : 'text-amber-glow'}`}>{customer.email || 'No email on file'}</div>
                </div>
                <button type="button" id="change-customer" className="btn-ghost" onClick={() => { focusNext.current = '[role="combobox"]'; setCustomer(null); }}>Change</button>
              </div>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1"><CustomerPicker label="Bill to" onPick={(c) => { focusNext.current = '#change-customer'; setCustomer(c); setCustomerId(c.id); }} /></div>
                <button type="button" className="btn-ghost" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> New customer</button>
              </div>
            )}
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field label="Invoice date"><Input type="date" required value={form.issueDate} onChange={(e) => e.target.value && set({ issueDate: e.target.value, dueDate: addDaysInput(e.target.value, Math.max(0, terms)) })} /></Field>
              <Field label="Due date" hint={terms === 0 ? 'Due on receipt' : `${terms} days`}><Input type="date" required min={form.issueDate} value={form.dueDate} onChange={(e) => e.target.value && set({ dueDate: e.target.value })} /></Field>
              <Field label="Service address" className="sm:col-span-2">
                <Input list={`${listId}-sites`} value={form.serviceAddress} onChange={(e) => set({ serviceAddress: e.target.value })} />
                <datalist id={`${listId}-sites`}>{(customer?.sites || []).map((s) => <option key={s._id} value={fmtAddress(s)} />)}</datalist>
              </Field>
            </div>
          </section>

          <section className="card p-5 sm:p-6">
            <h2 className="mb-4 font-display font-semibold">What you did</h2>
            <datalist id={`${listId}-services`}>{services.map((s) => <option key={s.name} value={s.name}>{money(s.priceCents)}</option>)}</datalist>
            <ol className="space-y-4">
              {form.items.map((item, n) => (
                <li key={n} className="grid grid-cols-6 gap-3 border-b border-white/5 pb-4 last:border-0 sm:grid-cols-12">
                  <Field label="Description" className="col-span-6 sm:col-span-6">
                    <Input required data-line={n} maxLength={500} list={`${listId}-services`} value={item.description} onChange={(e) => {
                      const s = services.find((x) => x.name === e.target.value);
                      const before = services.find((x) => x.name === item.description);
                      const untouched = !item.unitCents || item.unitCents === before?.priceCents; // never replace a price typed by hand
                      setItem(n, { description: e.target.value, ...(s && untouched && { unitCents: s.priceCents }) });
                    }} />
                  </Field>
                  <Field label="Qty" className="col-span-2 sm:col-span-2"><Input type="number" min="0" step="0.01" required value={item.quantity} onChange={(e) => setItem(n, { quantity: e.target.value })} /></Field>
                  <Field label="Price each" className="col-span-4 sm:col-span-3"><MoneyInput cents={item.unitCents} onChange={(unitCents) => setItem(n, { unitCents })} /></Field>
                  <button type="button" disabled={form.items.length === 1} aria-label={`Remove line ${n + 1}`} className="col-span-1 col-start-6 row-start-3 justify-self-end rounded-lg p-2.5 text-fog-400 hover:text-pest-400 disabled:opacity-30 sm:col-start-12 sm:row-start-1 sm:mt-6" onClick={() => { focusNext.current = `[data-line="${Math.max(0, n - 1)}"]`; set({ items: form.items.filter((_, j) => j !== n) }); }}><Trash2 className="h-4 w-4" /></button>
                  <div className="col-span-5 flex items-center justify-between gap-4 text-sm text-fog-400 sm:col-span-12">
                    {form.taxes.length > 0 ? (
                      <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-sentry-500" checked={item.taxable} onChange={(e) => setItem(n, { taxable: e.target.checked })} /> Charge tax</label>
                    ) : <span />}
                    <span className="tabular-nums">{money(lineCents(item))}</span>
                  </div>
                </li>
              ))}
            </ol>
            <button type="button" className="btn-ghost mt-2" onClick={() => { focusNext.current = `[data-line="${form.items.length}"]`; set({ items: [...form.items, blankLine()] }); }}><Plus className="h-4 w-4" /> Add line</button>
          </section>

          <section className="card grid gap-4 p-5 sm:p-6">
            <Field label="How to pay" hint="Printed on the invoice. Set your default in Settings."><Textarea className="min-h-16" maxLength={1000} placeholder="Interac e-Transfer to billing@yourcompany.ca" value={form.paymentInstructions} onChange={(e) => set({ paymentInstructions: e.target.value })} /></Field>
            <Field label="Notes for the customer"><Textarea className="min-h-16" maxLength={2000} value={form.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
          </section>
        </div>

        <aside>
          <div className="card space-y-4 p-5 lg:sticky lg:top-6">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Discount">
                <Select value={form.discount.type} onChange={(e) => set({ discount: { type: e.target.value, value: 0 } })}><option value="none">None</option><option value="percent">Percent</option><option value="amount">Dollars</option></Select>
              </Field>
              {form.discount.type === 'percent' && <Field label="Percent off"><Input type="number" min="0" max="100" step="0.01" value={form.discount.value === 0 ? '' : form.discount.value} onChange={(e) => set({ discount: { type: 'percent', value: e.target.value } })} /></Field>}
              {form.discount.type === 'amount' && <Field label="Amount off"><MoneyInput cents={form.discount.value} onChange={(value) => set({ discount: { type: 'amount', value } })} /></Field>}
            </div>
            <div>
              <span className="field-label">Taxes{form.province && ` (${form.province})`}</span>
              {form.taxes.map((x, n) => (
                <div key={n} className="mb-2 flex items-center gap-2">
                  <input className="input" aria-label="Tax name" required maxLength={20} value={x.name} onChange={(e) => set({ taxes: form.taxes.map((y, j) => (j === n ? { ...y, name: e.target.value } : y)) })} />
                  <input className="input w-24 shrink-0" aria-label={`${x.name} rate in percent`} type="number" min="0" max="30" step="0.001" required value={x.rate} onChange={(e) => set({ taxes: form.taxes.map((y, j) => (j === n ? { ...y, rate: e.target.value === '' ? '' : Number(e.target.value) } : y)) })} />
                  <span aria-hidden className="text-sm text-fog-400">%</span>
                  <button type="button" aria-label={`Remove ${x.name}`} className="p-1 text-fog-400 hover:text-pest-400" onClick={() => set({ taxes: form.taxes.filter((_, j) => j !== n) })}><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
              {form.taxes.length < 4 && <button type="button" className="text-sm text-sentry-400 hover:underline" onClick={() => set({ taxes: [...form.taxes, { name: 'PST', rate: 0, number: '' }] })}>Add a tax</button>}
            </div>
            <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 border-t border-white/10 pt-4 text-sm tabular-nums">
              <dt className="text-fog-400">Subtotal</dt><dd className="text-right">{money(t.subtotalCents)}</dd>
              {t.discountCents > 0 && <><dt className="text-fog-400">Discount</dt><dd className="text-right">−{money(t.discountCents)}</dd></>}
              {t.taxLines.map((x, n) => <div key={n} className="contents"><dt className="text-fog-400">{x.name} {x.rate}%</dt><dd className="text-right">{money(x.cents)}</dd></div>)}
              <dt className="pt-2 font-display text-lg font-semibold">Total</dt><dd className="pt-2 text-right font-display text-lg font-semibold">{money(t.totalCents)}</dd>
            </dl>
            {error && <p role="alert" className="text-sm text-pest-400">{error}</p>}
            <button className="btn-primary w-full" disabled={saving}>{saving ? 'Saving…' : 'Save and review'}</button>
            <p className="text-center text-xs text-fog-400">Nothing is sent until you choose Send.</p>
          </div>
        </aside>
      </div>
    </form>
    {/* Outside the form: HTML forms cannot be nested. */}
    {adding && <CustomerModal onClose={() => setAdding(false)} onSaved={(c) => { setCustomer(c); setCustomerId(c.id); }} />}
    </>
  );
}
