import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Archive, ArchiveRestore, FileText, KeyRound, Mail, MapPin, NotebookPen, Pencil, Phone, ReceiptText } from 'lucide-react';
import { BugSpinner, ConfirmModal, StatusBadge } from '../components/ui';
import { BackLink, Badge, TabNav } from '../components/business';
import { useListParams } from '../lib/useListParams';
import { ComposeModal, CustomerModal, LogModal } from '../components/CustomerModals';
import MessageList from '../components/MessageList';
import { errorMessage, useCustomerActionMutation, useCustomerQuery } from '../lib/api';
import { CUSTOMER_STATUS, CUSTOMER_TYPES, INVOICE_STATUS, MARKETING_BLOCK, fmtAddress, fmtDate } from '../lib/format';
import { money } from '../lib/money';

const Nothing = ({ children }) => <p className="card px-5 py-10 text-center text-sm text-fog-400">{children}</p>;

export default function CustomerView() {
  const { id } = useParams();
  const { data: c, isLoading, error } = useCustomerQuery(id);
  const [act, { isLoading: acting }] = useCustomerActionMutation();
  const [params, setParam] = useListParams();
  const [modal, setModal] = useState(null);
  const tab = params.get('tab') || '';

  if (isLoading) return <BugSpinner label="Loading customer" />;
  if (error) return <><BackLink to="/app/customers">Customers</BackLink><p role="alert" className="text-pest-400">{errorMessage(error, 'Customer not found')}</p></>;

  const run = async (action, done) => {
    try {
      const r = await act({ id, action }).unwrap();
      setModal(null);
      if (r.message?.status === 'simulated') toast('Statement saved. Not delivered: no mail server is connected.');
      else if (r.message && r.message.status !== 'sent') toast.error(`Not sent yet: ${r.message.error}`);
      else toast.success(done);
    } catch (err) {
      setModal(null);
      toast.error(errorMessage(err));
    }
  };

  return (
    <div>
      <BackLink to="/app/customers">Customers</BackLink>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-tight break-words sm:text-3xl">{c.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-fog-400">
            {CUSTOMER_TYPES[c.type]} <Badge map={CUSTOMER_STATUS} value={c.status} />
            {c.archived && <span className="chip bg-white/10">Archived</span>}
            {c.tags.map((t) => <span key={t} className="chip bg-white/5 text-fog-300">{t}</span>)}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!c.archived && <Link className="btn-primary" to={`/app/invoices/new?customer=${c.id}`}><ReceiptText className="h-4 w-4" /> New invoice</Link>}
          {c.email && <button className="btn-ghost" onClick={() => setModal('email')}><Mail className="h-4 w-4" /> Email</button>}
          <button className="btn-ghost" onClick={() => setModal('log')}><NotebookPen className="h-4 w-4" /> Log contact</button>
          <button className="btn-ghost" onClick={() => setModal('edit')}><Pencil className="h-4 w-4" /> Edit</button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="order-2 min-w-0 lg:order-1">
          <TabNav label="Customer sections" value={tab} onChange={(v) => setParam('tab', v)}
            tabs={[['', 'Service history', c.records.length], ['invoices', 'Invoices', c.invoices.length], ['contact', 'Contact history', c.messages.length], ['sites', 'Locations', c.sites.length]]} />
          <div className="mt-4">
            {tab === '' && (c.records.length ? (
              <div className="card divide-y divide-white/5">
                {c.records.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <Link to={`/app/records/${r.id}`} className="min-w-0 flex-1 hover:text-sentry-300">
                      <div className="text-sm font-medium">{(r.service?.targetPests || []).join(', ') || 'Service visit'}</div>
                      <div className="text-xs text-fog-400">{fmtDate(r.service?.date)}, {[r.site?.street, r.site?.city].filter(Boolean).join(', ') || r.jobNumber}{r.applicator?.name && `, by ${r.applicator.name}`}</div>
                    </Link>
                    <StatusBadge status={r.status} />
                    {r.status === 'completed' && <Link className="btn-ghost px-3 py-1.5" to={`/app/invoices/new?record=${r.id}`}>Invoice</Link>}
                  </div>
                ))}
              </div>
            ) : <Nothing>No service records linked yet. Pick this customer when you start a new record.</Nothing>)}

            {tab === 'invoices' && (c.invoices.length ? (
              <div className="card table-wrap" tabIndex={0} role="region" aria-label="Invoices">
                <table className="table">
                  <thead><tr><th scope="col">Invoice</th><th scope="col">Due</th><th scope="col">Status</th><th scope="col" className="num">Total</th><th scope="col" className="num">Balance</th></tr></thead>
                  <tbody>
                    {c.invoices.map((i) => (
                      <tr key={i.id}>
                        <td><Link className="font-medium hover:text-sentry-300" to={`/app/invoices/${i.id}`}>{i.number || 'Draft'}</Link></td>
                        <td className="whitespace-nowrap">{fmtDate(i.dueDate)}</td><td><Badge map={INVOICE_STATUS} value={i.displayStatus} /></td>
                        <td className="num">{money(i.totalCents)}</td><td className="num">{i.status === 'open' ? money(i.balanceCents) : money(0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Nothing>No invoices yet.</Nothing>)}

            {tab === 'contact' && (c.messages.length ? <MessageList items={c.messages} /> : <Nothing>No contact yet. Send an email or log a call.</Nothing>)}

            {tab === 'sites' && (c.sites.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {c.sites.map((s) => (
                  <div key={s._id} className="card p-5 text-sm">
                    <div className="flex items-start gap-2 font-medium"><MapPin aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-sentry-400" /> {s.label || s.street}</div>
                    <div className="mt-1 text-fog-300">{fmtAddress(s)}</div>
                    {s.accessNotes && <div className="mt-3 flex items-start gap-2 text-fog-400"><KeyRound aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {s.accessNotes}</div>}
                  </div>
                ))}
              </div>
            ) : <Nothing>No service locations. Use Edit to add one.</Nothing>)}
          </div>
        </div>

        <aside className="order-1 space-y-4 lg:order-2">
          <section className="card p-5">
            <h2 className="text-sm text-fog-400">Owing now</h2>
            <div className="font-display text-3xl font-semibold">{money(c.totals.balance)}</div>
            <p className="mt-1 text-sm text-fog-400">{money(c.totals.paid)} paid of {money(c.totals.invoiced)} invoiced</p>
            {c.totals.balance > 0 && c.email && <button className="btn-ghost mt-4 w-full" disabled={acting} onClick={() => run('statement', 'Statement sent')}><FileText className="h-4 w-4" /> Email statement</button>}
          </section>
          <section className="card space-y-3 p-5 text-sm">
            <h2 className="font-display font-semibold">Contact</h2>
            {c.contactName && <div>{c.contactName}</div>}
            {c.email ? <a href={`mailto:${c.email}`} className="flex items-center gap-2 break-all hover:text-sentry-300"><Mail aria-hidden className="h-4 w-4 shrink-0 text-fog-400" /> {c.email}</a> : <div className="text-amber-glow">No email: invoices cannot be sent</div>}
            {c.phone && <a href={`tel:${c.phone}`} className="flex items-center gap-2 hover:text-sentry-300"><Phone aria-hidden className="h-4 w-4 shrink-0 text-fog-400" /> {c.phone}</a>}
            {fmtAddress(c.billing) && <div className="flex items-start gap-2"><MapPin aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-fog-400" /> {fmtAddress(c.billing)}</div>}
          </section>
          <section className="card p-5 text-sm">
            <h2 className="mb-1 font-display font-semibold">Marketing email</h2>
            {c.marketingBlock ? <p className="text-fog-400">Off: {MARKETING_BLOCK[c.marketingBlock]}</p> : <p>Allowed, {c.consent.status} consent since {fmtDate(c.consent.at)}{c.consent.source && ` (${c.consent.source})`}</p>}
          </section>
          {c.notes && <section className="card p-5 text-sm"><h2 className="mb-1 font-display font-semibold">Notes</h2><p className="break-words whitespace-pre-line text-fog-300">{c.notes}</p></section>}
          {c.archived
            ? <button className="btn-ghost w-full" disabled={acting} onClick={() => run('restore', 'Customer restored')}><ArchiveRestore className="h-4 w-4" /> Restore customer</button>
            : <button className="btn w-full text-fog-400 hover:text-pest-400" onClick={() => setModal('archive')}><Archive className="h-4 w-4" /> Archive customer</button>}
        </aside>
      </div>

      {modal === 'edit' && <CustomerModal customer={c} onClose={() => setModal(null)} />}
      {modal === 'email' && <ComposeModal customer={c} onClose={() => setModal(null)} />}
      {modal === 'log' && <LogModal customer={c} onClose={() => setModal(null)} />}
      <ConfirmModal open={modal === 'archive'} onClose={() => setModal(null)} title={`Archive ${c.name}?`} confirmLabel="Archive customer" busy={acting} onConfirm={() => run('archive', 'Customer archived')}>
        They leave your lists and get no more marketing. Their records and invoices stay, and you can restore them any time.
      </ConfirmModal>
    </div>
  );
}
