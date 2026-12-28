import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { Ban, CircleDollarSign, Copy, Download, ExternalLink, Link2, Pencil, Send, Trash2 } from 'lucide-react';
import { BugSpinner, ConfirmModal, Field, FormError, Input, Modal, Select, Textarea } from '../components/ui';
import { BackLink, Badge, MoneyInput, PreviewModeNotice } from '../components/business';
import InvoicePaper from '../components/InvoicePaper';
import { errorMessage, fetchFile, useDeleteInvoiceMutation, useInvoiceActionMutation, useInvoiceQuery } from '../lib/api';
import { INVOICE_STATUS, MESSAGE_KINDS, MESSAGE_STATUS, PAYMENT_METHODS, fmtDate, fmtDateTime } from '../lib/format';
import { money, todayInput } from '../lib/money';

function SendModal({ inv, onClose, act, busy }) {
  const [m, setM] = useState({ to: inv.billTo.email || '', subject: inv.email.subject, message: inv.email.body });
  const [error, setError] = useState(null);
  const { org } = useSelector((s) => s.auth);
  const unregistered = inv.taxCents > 0 && inv.taxes.some((t) => !t.number);
  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      const r = await act({ id: inv.id, action: 'send', body: m }).unwrap();
      if (r.delivery.status === 'sent') toast.success(`${r.number} sent to ${r.delivery.to}`);
      else if (r.delivery.status === 'simulated') toast(`${r.number} is ready. The email was saved but not delivered: no mail server is connected.`, { duration: 7000 });
      else toast.error(`${r.number} was issued, but the email did not go out: ${r.delivery.error}`, { duration: 9000 });
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  return (
    <Modal open onClose={onClose} title={`Send ${inv.number || 'invoice'}`} wide>
      <form onSubmit={submit} className="space-y-4">
        <Field label="To" required><Input type="email" required data-autofocus={!m.to || undefined} value={m.to} onChange={(e) => setM({ ...m, to: e.target.value })} /></Field>
        <Field label="Subject" required><Input required maxLength={200} value={m.subject} onChange={(e) => setM({ ...m, subject: e.target.value })} /></Field>
        <Field label="Message" required hint="A View invoice button and your contact details are added at the bottom. The PDF is attached."><Textarea required className="min-h-40" maxLength={5000} value={m.message} onChange={(e) => setM({ ...m, message: e.target.value })} /></Field>
        {unregistered && <p className="rounded-xl bg-amber-glow/10 p-3 text-sm text-amber-glow">This invoice charges tax but shows no registration number. Business customers need it to claim the tax back. <Link className="underline" to="/app/settings#billing">Add it in Settings</Link></p>}
        {!inv.paymentInstructions && <p className="rounded-xl bg-amber-glow/10 p-3 text-sm text-amber-glow">This invoice does not say how to pay you. <Link className="underline" to="/app/settings#billing">Add it in Settings</Link>, or edit this invoice.</p>}
        {inv.totalCents <= 0 && <p className="rounded-xl bg-amber-glow/10 p-3 text-sm text-amber-glow">The total is $0. Edit the invoice and add a price before sending it.</p>}
        {!org?.email && <p className="rounded-xl bg-amber-glow/10 p-3 text-sm text-amber-glow">Your company has no email in Settings, so replies will not reach you.</p>}
        {inv.status === 'draft' && <p className="text-sm text-fog-400">Sending gives the invoice its number and locks it. To correct it later, void it and make a copy.</p>}
        <FormError>{error}</FormError>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || inv.totalCents <= 0}><Send className="h-4 w-4" /> {busy ? 'Sending…' : inv.balanceCents > 0 ? `Send ${money(inv.balanceCents)} invoice` : 'Send a copy'}</button>
        </div>
      </form>
    </Modal>
  );
}

function PaymentModal({ inv, onClose, act, busy, emailLive }) {
  const [p, setP] = useState({ amountCents: inv.balanceCents, method: 'etransfer', date: todayInput(), reference: '', sendReceipt: !!inv.billTo.email && emailLive });
  const [error, setError] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      const r = await act({ id: inv.id, action: 'payments', body: p }).unwrap();
      toast.success(r.status === 'paid' ? `${r.number} is paid in full` : `${money(p.amountCents)} recorded, ${money(r.balanceCents)} left`);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  return (
    <Modal open onClose={onClose} title={`Record a payment on ${inv.number}`}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <Field label="Amount received" hint={`${money(inv.balanceCents)} owing`}><MoneyInput data-autofocus cents={p.amountCents} onChange={(amountCents) => setP((x) => ({ ...x, amountCents }))} /></Field>
          <Field label="Date"><Input type="date" required max={todayInput()} value={p.date} onChange={(e) => setP({ ...p, date: e.target.value })} /></Field>
          <Field label="Paid by"><Select value={p.method} onChange={(e) => setP({ ...p, method: e.target.value })}>{Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Reference"><Input placeholder="Cheque or transfer no." value={p.reference} onChange={(e) => setP({ ...p, reference: e.target.value })} /></Field>
        </div>
        {inv.billTo.email && (
          <label className="flex items-center gap-2.5 text-sm"><input type="checkbox" className="h-4 w-4 accent-sentry-500" checked={p.sendReceipt} onChange={(e) => setP({ ...p, sendReceipt: e.target.checked })} /> Email a receipt to {inv.billTo.email}</label>
        )}
        <FormError>{error}</FormError>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={busy || !p.amountCents}>Record payment</button>
        </div>
      </form>
    </Modal>
  );
}

const ACTIONS = { created: 'Created', issued: 'Issued', sent: 'Sent', send_queued: 'Email waiting to be sent', send_failed: 'Email failed', payment: 'Payment', payment_removed: 'Payment removed', voided: 'Voided' };

export default function InvoiceView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { data: inv, isLoading, error } = useInvoiceQuery(id);
  const [act, { isLoading: busy }] = useInvoiceActionMutation();
  const [del, { isLoading: deleting }] = useDeleteInvoiceMutation();
  const [modal, openModal] = useState(null);
  const [failed, setFailed] = useState(null); // shown inside the open dialog
  const setModal = (m) => { setFailed(null); openModal(m); };
  const [reason, setReason] = useState('');
  const [removing, setRemoving] = useState(null);

  if (isLoading) return <BugSpinner label="Loading invoice" />;
  if (error && !inv) return <><BackLink to="/app/invoices">Invoices</BackLink><p role="alert" className="text-pest-400">{errorMessage(error, 'Invoice not found')}</p></>;

  const run = async (args, done, then) => {
    setFailed(null);
    try {
      const r = await act({ id, ...args }).unwrap();
      toast.success(done);
      setModal(null);
      then?.(r);
    } catch (err) {
      if (modal || removing) setFailed(errorMessage(err));
      else toast.error(errorMessage(err));
    }
  };
  const remove = async () => {
    try {
      navigate('/app/invoices', { replace: true });
      await del(id).unwrap();
      toast.success('Draft deleted');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(inv.url);
      toast.success('Customer link copied');
    } catch {
      window.prompt('Copy this link', inv.url);
    }
  };
  const draft = inv.status === 'draft';
  const open = inv.status === 'open';

  return (
    <div>
      <BackLink to="/app/invoices">Invoices</BackLink>
      <div className="no-print mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">{inv.number || 'Draft invoice'}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-fog-400">
            <Link to={`/app/customers/${inv.customerId}`} className="hover:text-sentry-300">{inv.billTo.name}</Link>
            <Badge map={INVOICE_STATUS} value={inv.displayStatus} />
            {inv.daysOverdue > 0 && <span className="text-pest-400">{inv.daysOverdue} day{inv.daysOverdue === 1 ? '' : 's'} late</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {(draft || (open && !inv.sentAt)) && <button className="btn-primary" onClick={() => setModal('send')}><Send className="h-4 w-4" /> Send to customer</button>}
          {open && <button className={inv.sentAt ? 'btn-primary' : 'btn-ghost'} onClick={() => setModal('pay')}><CircleDollarSign className="h-4 w-4" /> Record payment</button>}
          {inv.sentAt && inv.status !== 'void' && <button className="btn-ghost" onClick={() => setModal('send')}><Send className="h-4 w-4" /> Send again</button>}
          {draft && <Link className="btn-ghost" to={`/app/invoices/${id}/edit`}><Pencil className="h-4 w-4" /> Edit</Link>}
          <button className="btn-ghost" onClick={() => dispatch(fetchFile(`/invoices/${id}/pdf`, `${inv.number || 'draft'}.pdf`)).catch((e) => toast.error(errorMessage(e)))}><Download className="h-4 w-4" /> PDF</button>
        </div>
      </div>
      <PreviewModeNotice live={inv.emailLive} />

      <div className="grid gap-6 lg:grid-cols-[1fr_290px] print:block">
        <div className="min-w-0"><InvoicePaper inv={inv} /></div>
        <aside className="no-print space-y-4 text-sm">
          <section className="card p-5">
            <h2 className="text-fog-400">{inv.status === 'void' ? 'Cancelled' : inv.status === 'paid' ? 'Paid in full' : 'Balance due'}</h2>
            <div className="font-display text-3xl font-semibold">{money(inv.status === 'void' ? 0 : inv.status === 'paid' ? inv.totalCents : inv.balanceCents)}</div>
            {inv.status === 'void' && <p className="mt-1 text-fog-400">{inv.voided?.reason}</p>}
            {!draft && inv.status !== 'void' && <p className="mt-1 text-fog-400">{inv.viewedAt ? `Opened by the customer ${fmtDateTime(inv.viewedAt)}` : 'Not opened by the customer yet'}</p>}
            {inv.payments.length > 0 && (
              <ul className="mt-4 space-y-2 border-t border-white/5 pt-4">
                {inv.payments.map((p) => (
                  <li key={p._id} className="flex items-start justify-between gap-2">
                    <div><div className="font-medium tabular-nums">{money(p.amountCents)}</div><div className="text-xs text-fog-400">{PAYMENT_METHODS[p.method]}, {fmtDate(p.date)}{p.reference && `, ${p.reference}`}</div></div>
                    <button className="p-1 text-fog-400 hover:text-pest-400" aria-label={`Remove payment of ${money(p.amountCents)}`} onClick={() => setRemoving(p)}><Trash2 className="h-3.5 w-3.5" /></button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card divide-y divide-white/5 overflow-hidden [&>*]:flex [&>*]:w-full [&>*]:items-center [&>*]:gap-2.5 [&>*]:px-5 [&>*]:py-3 [&>*]:text-left hover:[&>*]:bg-white/[0.04]">
            {!draft && <button onClick={copyLink}><Link2 className="h-4 w-4 text-fog-400" /> Copy customer link</button>}
            {!draft && <a href={new URL(inv.url).pathname} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4 text-fog-400" /> See what the customer sees</a>}
            {draft && <button disabled={busy} onClick={() => setModal('issue')}><ExternalLink className="h-4 w-4 text-fog-400" /> Issue without emailing</button>}
            <button disabled={busy} onClick={() => run({ action: 'duplicate' }, 'Copy created', (r) => navigate(`/app/invoices/${r.id}/edit`))}><Copy className="h-4 w-4 text-fog-400" /> Make a copy</button>
            {draft && <button className="text-pest-400" onClick={() => setModal('delete')}><Trash2 className="h-4 w-4" /> Delete draft</button>}
            {open && <button className="text-pest-400" onClick={() => setModal('void')}><Ban className="h-4 w-4" /> Void invoice</button>}
          </section>

          {inv.messages.length > 0 && (
            <section className="card p-5">
              <h2 className="mb-3 font-display font-semibold">Emails</h2>
              <ul className="space-y-3">
                {inv.messages.map((m) => (
                  <li key={m._id}><div className="flex items-center justify-between gap-2">{MESSAGE_KINDS[m.kind]} <Badge map={MESSAGE_STATUS} value={m.status} /></div><div className="text-xs break-words text-fog-400">{m.to}, {fmtDateTime(m.sentAt || m.createdAt)}</div>{m.error && <div className="text-xs break-words text-pest-400">{m.error}</div>}</li>
                ))}
              </ul>
            </section>
          )}
          <section className="card p-5">
            <h2 className="mb-3 font-display font-semibold">History</h2>
            <ul className="space-y-2.5 text-xs text-fog-400">
              {inv.history.map((h) => <li key={h._id}><span className="text-fog-100">{ACTIONS[h.action.split('.')[1]] || h.action}</span> by {h.actorName}, {fmtDateTime(h.createdAt)}{['payment', 'payment_removed', 'voided', 'sent'].includes(h.action.split('.')[1]) && <div className="break-words">{h.summary}</div>}</li>)}
            </ul>
          </section>
        </aside>
      </div>

      {modal === 'send' && <SendModal inv={inv} act={act} busy={busy} onClose={() => setModal(null)} />}
      {modal === 'pay' && <PaymentModal inv={inv} act={act} busy={busy} emailLive={inv.emailLive} onClose={() => setModal(null)} />}
      <ConfirmModal error={failed} open={modal === 'issue'} onClose={() => setModal(null)} danger={false} title="Issue without emailing?" confirmLabel="Issue invoice" busy={busy} onConfirm={() => run({ action: 'issue' }, 'Invoice issued')}>
        It gets its number and is locked. Use this when you hand over a printed copy or send the link yourself.
      </ConfirmModal>
      <ConfirmModal open={modal === 'delete'} onClose={() => setModal(null)} title="Delete this draft?" confirmLabel="Delete draft" busy={deleting} onConfirm={remove}>It has not been sent to anyone. This cannot be undone.</ConfirmModal>
      <ConfirmModal error={failed} open={!!removing} onClose={() => { setFailed(null); setRemoving(null); }} title="Remove this payment?" confirmLabel="Remove payment" busy={busy}
        onConfirm={() => run({ action: `payments/${removing._id}`, method: 'DELETE' }, 'Payment removed', () => setRemoving(null))}>
        {removing && `${money(removing.amountCents)} goes back to owing. The removal is kept in the history.`}
      </ConfirmModal>
      <Modal open={modal === 'void'} onClose={() => setModal(null)} title={`Void ${inv.number}?`}
        footer={<><button className="btn-ghost" onClick={() => setModal(null)}>Keep it</button><button className="btn-danger" disabled={busy || reason.trim().length < 5} onClick={() => run({ action: 'void', body: { reason } }, `${inv.number} voided`)}>Void invoice</button></>}>
        <p className="mb-3 text-sm text-fog-300">The customer will see it as cancelled and nothing will be owing. The number stays on file for your tax records.</p>
        <Field label="Reason" hint="At least 5 characters"><Textarea data-autofocus className="min-h-16" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <FormError>{failed}</FormError>
      </Modal>
    </div>
  );
}
