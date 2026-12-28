import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import toast from 'react-hot-toast';
import { Download, Pencil, Plus, Trash2 } from 'lucide-react';
import { BugSpinner, ConfirmModal, Field, FormError, Input, Modal, PageHeader, Select, Textarea } from '../components/ui';
import { MoneyInput, TabNav } from '../components/business';
import { useListParams } from '../lib/useListParams';
import { errorMessage, fetchFile, useDeleteExpenseMutation, useExpensesQuery, useFinanceQuery, useSaveExpenseMutation } from '../lib/api';
import { EXPENSE_CATEGORIES, fmtDate, toDateInput } from '../lib/format';
import { money, moneyCompact, moneyShort, todayInput } from '../lib/money';

function ranges() {
  const today = todayInput();
  const [y, m] = today.split('-').map(Number);
  const p = (n) => String(n).padStart(2, '0');
  const end = (yy, mm) => `${yy}-${p(mm)}-${p(new Date(Date.UTC(yy, mm, 0)).getUTCDate())}`;
  const q = Math.floor((m - 1) / 3) * 3 + 1;
  return {
    month: ['This month', `${y}-${p(m)}-01`, end(y, m)],
    quarter: ['This quarter', `${y}-${p(q)}-01`, end(y, q + 2)],
    year: ['This year', `${y}-01-01`, `${y}-12-31`],
    lastyear: ['Last year', `${y - 1}-01-01`, `${y - 1}-12-31`],
  };
}

// Validated for colour-blind separation on the card surface.
const IN = '#0fa968';
const OUT = '#8a7cf0';
const monthLabel = (m, long) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-CA', { month: long ? 'long' : 'short', ...(long && { year: 'numeric' }), timeZone: 'UTC' });

function niceMax(v) {
  if (v <= 0) return 10000;
  const mag = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 4, 5, 10].map((n) => n * mag).find((n) => n >= v);
}

function CashChart({ data }) {
  const [hover, setHover] = useState(null);
  const max = niceMax(Math.max(...data.flatMap((d) => [d.collected, d.expenses])));
  return (
    <figure>
      <figcaption className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display font-semibold">Money in and out</h2>
        <div className="flex gap-4 text-sm text-fog-300">
          {[['Payments received', IN], ['Expenses', OUT]].map(([l, c]) => <span key={l} className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />{l}</span>)}
        </div>
      </figcaption>
      <div className="flex">
        <div aria-hidden className="relative h-52 w-10 shrink-0 sm:w-14 text-xs text-fog-400 tabular-nums">
          {[0, 0.5, 1].map((g) => <span key={g} className="absolute right-2 translate-y-1/2" style={{ bottom: `${g * 100}%` }}>{moneyCompact(max * g)}</span>)}
        </div>
        <div className="relative min-w-0 flex-1">
          <div aria-hidden className="absolute inset-x-0 top-0 h-52">{[0, 0.5, 1].map((g) => <div key={g} className="absolute inset-x-0 border-t border-white/[0.07]" style={{ bottom: `${g * 100}%` }} />)}</div>
          <div className="relative flex">
            {data.map((d, i) => (
              <button key={d.month} type="button" className="relative min-w-0 flex-1 rounded-t" onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                aria-label={`${monthLabel(d.month, true)}: ${money(d.collected)} received, ${money(d.expenses)} spent`}>
                <span className={`flex h-52 items-end justify-center gap-0.5 ${hover === i ? 'bg-white/[0.04]' : ''}`}>
                  {[[d.collected, IN], [d.expenses, OUT]].map(([v, c]) => <span key={c} className="w-[36%] max-w-6 rounded-t-[4px]" style={{ background: c, height: `${(v / max) * 100}%`, minHeight: v ? 2 : 0 }} />)}
                </span>
                <span aria-hidden className={`mt-2 block text-center text-xs text-fog-400 ${data.length > 7 && i % 2 ? 'max-sm:invisible' : ''}`}>{data.length <= 24 ? monthLabel(d.month) : i % 6 === 0 ? d.month : ''}</span>
                {hover === i && (
                  <span className={`pointer-events-none absolute top-2 z-10 rounded-lg border border-white/10 bg-ink-700 px-3 py-2 text-left text-xs whitespace-nowrap shadow-xl ${i > data.length / 2 ? 'right-full' : 'left-full'}`}>
                    <span className="block font-medium">{monthLabel(d.month, true)}</span>
                    <span className="block text-fog-300">In {money(d.collected)}</span><span className="block text-fog-300">Out {money(d.expenses)}</span>
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-fog-400 hover:text-fog-100">Show as a table</summary>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Money in and out by month"><table className="table mt-2">
          <thead><tr><th scope="col">Month</th><th scope="col" className="num">Received</th><th scope="col" className="num">Spent</th><th scope="col" className="num">Difference</th></tr></thead>
          <tbody>{data.map((d) => <tr key={d.month}><td>{monthLabel(d.month, true)}</td><td className="num">{money(d.collected)}</td><td className="num">{money(d.expenses)}</td><td className="num">{money(d.collected - d.expenses)}</td></tr>)}</tbody>
        </table></div>
      </details>
    </figure>
  );
}

const AGING = [['current', 'Not due yet'], ['d30', '1 to 30 days late'], ['d60', '31 to 60 days'], ['d90', '61 to 90 days'], ['older', 'Over 90 days']];

function Bars({ rows, empty }) {
  const max = Math.max(1, ...rows.map((r) => r.cents));
  if (!rows.some((r) => r.cents)) return <p className="text-sm text-fog-400">{empty}</p>;
  return (
    <ul className="space-y-3 text-sm">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="mb-1 flex justify-between gap-3">{r.to ? <Link className="truncate hover:text-sentry-300" to={r.to}>{r.label}</Link> : <span className="truncate">{r.label}</span>}<span className="tabular-nums">{money(r.cents)}</span></div>
          <div className="h-2"><div className="h-full rounded-r-[4px]" style={{ width: `${(r.cents / max) * 100}%`, background: r.color || IN }} /></div>
        </li>
      ))}
    </ul>
  );
}

function Overview({ range }) {
  const { data: d, isLoading, isFetching, error } = useFinanceQuery(range);
  if (isLoading) return <BugSpinner label="Adding it up" />;
  if (error) return <p role="alert" className="text-pest-400">{errorMessage(error)}</p>;
  const taxIn = d.tax.collected.reduce((n, t) => n + t.cents, 0);
  return (
    <div className={`space-y-4 transition ${isFetching ? 'opacity-70' : ''}`}>
      <section className="card grid gap-6 p-6 sm:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div><h2 className="text-sm text-fog-400">Left after expenses</h2><div className="font-display text-4xl font-semibold tracking-tight">{moneyShort(d.net)}</div><p className="mt-1 text-xs text-fog-400">Cash received minus expenses, taxes included</p></div>
        {[['Payments received', d.collected, ''], ['Expenses', d.expenses, ''], ['Invoiced', d.invoiced, `${d.invoiceCount} invoice${d.invoiceCount === 1 ? '' : 's'}, tax included`]].map(([l, v, sub]) => (
          <div key={l}><h2 className="text-sm text-fog-400">{l}</h2><div className="font-display text-2xl font-semibold">{moneyShort(v)}</div>{sub && <p className="mt-1 text-xs text-fog-400">{sub}</p>}</div>
        ))}
      </section>
      <section className="card p-4 sm:p-6"><CashChart data={d.monthly} /></section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-6">
          <div className="mb-4 flex items-baseline justify-between gap-3"><h2 className="font-display font-semibold">Owing to you today</h2><Link className="text-sm text-sentry-400 hover:underline" to="/app/invoices?status=open">See invoices</Link></div>
          <p className="mb-4 text-sm text-fog-400">{money(d.outstanding)} in total{d.overdue > 0 && `, ${money(d.overdue)} past due`}. All dates, not only this period.</p>
          <Bars empty="Nobody owes you anything." rows={AGING.map(([k, label]) => ({ label, cents: d.aging[k] }))} />
        </section>
        <section className="card p-6">
          <h2 className="mb-4 font-display font-semibold">Sales tax for this period</h2>
          <dl className="grid grid-cols-[1fr_auto] gap-y-2 text-sm tabular-nums">
            {d.tax.collected.map((t) => <div key={t.name} className="contents"><dt>{t.name} charged on invoices</dt><dd className="text-right">{money(t.cents)}</dd></div>)}
            {!d.tax.collected.length && <><dt>Tax charged on invoices</dt><dd className="text-right">{money(0)}</dd></>}
            <dt>Tax paid on expenses</dt><dd className="text-right">−{money(d.tax.paid)}</dd>
            <dt className="border-t border-white/10 pt-2 font-semibold">{taxIn - d.tax.paid >= 0 ? 'Estimated to remit' : 'Estimated refund'}</dt><dd className="border-t border-white/10 pt-2 text-right font-semibold">{money(Math.abs(taxIn - d.tax.paid))}</dd>
          </dl>
          <p className="mt-4 text-xs text-fog-400">Counted by invoice date, whether or not it was paid. Provincial sales tax may not be claimable. Check with your accountant before you file.</p>
        </section>
        <section className="card p-6"><h2 className="mb-4 font-display font-semibold">Where the money went</h2><Bars empty="No expenses in this period." rows={d.categories.map((c) => ({ label: EXPENSE_CATEGORIES[c.category], cents: c.cents, color: OUT }))} /></section>
        <section className="card p-6"><h2 className="mb-4 font-display font-semibold">Best customers</h2><Bars empty="No payments in this period." rows={d.topCustomers.map((c) => ({ label: c.name, cents: c.cents, to: `/app/customers/${c.id}` }))} /></section>
      </div>
    </div>
  );
}

function ExpenseModal({ expense, onClose }) {
  const [save, { isLoading, error }] = useSaveExpenseMutation();
  const [e, setE] = useState(() => ({ date: expense ? toDateInput(expense.date) : todayInput(), vendor: expense?.vendor || '', category: expense?.category || 'products', amountCents: expense?.amountCents || 0, taxCents: expense?.taxCents || 0, reference: expense?.reference || '', notes: expense?.notes || '' }));
  const set = (k) => (ev) => setE({ ...e, [k]: ev.target.value });
  const submit = async (ev) => {
    ev.preventDefault();
    try {
      await save({ id: expense?.id, ...e }).unwrap();
      toast.success('Expense saved');
      onClose();
    } catch { /* shown in the form */ }
  };
  return (
    <Modal open onClose={onClose} title={expense ? 'Edit expense' : 'Add expense'}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Paid to" required><Input required data-autofocus maxLength={160} value={e.vendor} onChange={set('vendor')} /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Date"><Input type="date" required value={e.date} onChange={set('date')} /></Field>
          <Field label="Category"><Select value={e.category} onChange={set('category')}>{Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Total paid" hint="Tax included"><MoneyInput cents={e.amountCents} onChange={(amountCents) => setE((x) => ({ ...x, amountCents }))} /></Field>
          <Field label="Tax in that total" hint="GST/HST/QST on the receipt"><MoneyInput cents={e.taxCents} onChange={(taxCents) => setE((x) => ({ ...x, taxCents }))} /></Field>
        </div>
        <Field label="Receipt or reference no."><Input value={e.reference} onChange={set('reference')} /></Field>
        <Field label="Notes"><Textarea className="min-h-16" value={e.notes} onChange={set('notes')} /></Field>
        <FormError>{error && errorMessage(error)}</FormError>
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={isLoading || !e.amountCents}>Save expense</button></div>
      </form>
    </Modal>
  );
}

function Expenses({ range, onEdit }) {
  const { data, isLoading, error } = useExpensesQuery(range);
  const [del, { isLoading: deleting }] = useDeleteExpenseMutation();
  const [target, setTarget] = useState(null);
  if (isLoading) return <BugSpinner label="Loading expenses" />;
  if (error) return <p role="alert" className="text-pest-400">{errorMessage(error)}</p>;
  if (!data.items.length) return <p className="card px-5 py-12 text-center text-sm text-fog-400">No expenses in this period. Add one to see what you really keep.</p>;
  return (
    <div className="card table-wrap" tabIndex={0} role="region" aria-label="Expenses">
      <table className="table">
        <thead><tr><th scope="col" className="hidden sm:table-cell">Date</th><th scope="col">Paid to</th><th scope="col" className="hidden sm:table-cell">Category</th><th scope="col" className="num hidden sm:table-cell">Tax</th><th scope="col" className="num">Total</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>
          {data.items.map((e) => (
            <tr key={e.id}>
              <td className="hidden whitespace-nowrap sm:table-cell">{fmtDate(e.date)}</td>
              <td className="[overflow-wrap:anywhere]"><div className="font-medium">{e.vendor}</div><div className="text-xs text-fog-400 sm:hidden">{fmtDate(e.date)}</div><div className="text-xs text-fog-400">{[e.reference, e.notes].filter(Boolean).join(', ')}</div></td>
              <td className="hidden text-fog-300 sm:table-cell">{EXPENSE_CATEGORIES[e.category]}</td><td className="num hidden text-fog-300 sm:table-cell">{money(e.taxCents)}</td><td className="num font-medium">{money(e.amountCents)}</td>
              <td className="num max-sm:px-2"><button className="p-1.5 text-fog-400 hover:text-fog-100" aria-label={`Edit ${e.vendor}`} onClick={() => onEdit(e)}><Pencil className="h-4 w-4" /></button><button className="p-1.5 text-fog-400 hover:text-pest-400" aria-label={`Delete ${e.vendor}`} onClick={() => setTarget(e)}><Trash2 className="h-4 w-4" /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.total > data.items.length && <p className="border-t border-white/5 px-5 py-3 text-sm text-fog-400">Showing the latest {data.items.length} of {data.total}. Choose a shorter period, or use Export for all of them.</p>}
      <ConfirmModal open={!!target} onClose={() => setTarget(null)} title="Delete this expense?" confirmLabel="Delete expense" busy={deleting}
        onConfirm={async () => { try { await del(target.id).unwrap(); toast.success('Expense deleted'); } catch (err) { toast.error(errorMessage(err)); } setTarget(null); }}>
        {target && `${target.vendor}, ${money(target.amountCents)}. This cannot be undone.`}
      </ConfirmModal>
    </div>
  );
}

/** Keeps what is being typed to itself until it is a whole, sensible date. */
function RangeDate({ value, onCommit, ...props }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const fits = (v) => v && v >= (props.min || '2000-01-01') && v <= (props.max || '2100-01-01');
  return <Input type="date" {...props} value={text} invalid={!!text && !fits(text)} onChange={(e) => setText(e.target.value)}
    onBlur={() => { if (!fits(text)) setText(value); else if (text !== value) onCommit(text); }} onKeyDown={(e) => { if (e.key === 'Enter' && fits(text)) onCommit(text); }} />;
}

export default function Finance() {
  const dispatch = useDispatch();
  const [params, setParam] = useListParams();
  const presets = useMemo(ranges, []);
  const [editing, setEditing] = useState(null); // {} for new
  const tab = params.get('tab') || '';
  const key = params.get('period') || 'year';
  const custom = key.includes('_') ? key.split('_') : null;
  const [, from, to] = custom ? ['', ...custom] : presets[key] || presets.year;
  const range = { from, to };
  const download = (type) => dispatch(fetchFile(`/finance/export/${type}?from=${from}&to=${to}`, `${type}-${from}-to-${to}.csv`)).catch((e) => toast.error(errorMessage(e)));

  return (
    <div>
      <PageHeader title="Finance" actions={<button className="btn-primary" onClick={() => setEditing({})}><Plus className="h-4 w-4" /> Add expense</button>}>What came in, what went out, and what is still owing.</PageHeader>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <Field label="Period"><Select className="sm:w-44" value={custom ? 'custom' : key} onChange={(e) => setParam('period', e.target.value === 'custom' ? `${from}_${to}` : e.target.value)}>{Object.entries(presets).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}<option value="custom">Custom dates</option></Select></Field>
        {custom && (
          <>
            <Field label="From"><RangeDate max={to} value={from} onCommit={(v) => setParam('period', `${v}_${to}`)} /></Field>
            <Field label="To"><RangeDate min={from} value={to} onCommit={(v) => setParam('period', `${from}_${v}`)} /></Field>
          </>
        )}
      </div>
      <TabNav label="Finance sections" value={tab} onChange={(v) => setParam('tab', v)} tabs={[['', 'Overview'], ['expenses', 'Expenses'], ['export', 'Export']]} />
      <div className="mt-5">
        {tab === '' && <Overview range={range} />}
        {tab === 'expenses' && <Expenses range={range} onEdit={setEditing} />}
        {tab === 'export' && (
          <div className="card divide-y divide-white/5">
            {[['invoices', 'Invoices', 'Every issued invoice with subtotal, tax and balance'], ['payments', 'Payments', 'Each payment received, by date'], ['expenses', 'Expenses', 'Each expense with the tax included'], ['customers', 'Customers', 'Your full customer list, all dates']].map(([k, l, d]) => (
              <div key={k} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><div className="font-medium">{l}</div><div className="text-sm text-fog-400">{d}</div></div><button className="btn-ghost" onClick={() => download(k)}><Download className="h-4 w-4" /> Download CSV</button></div>
            ))}
          </div>
        )}
      </div>
      {editing && <ExpenseModal expense={editing.id ? editing : null} onClose={() => setEditing(null)} />}
    </div>
  );
}
