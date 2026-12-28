import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Megaphone, Plus, Send } from 'lucide-react';
import { BugSpinner, ConfirmModal, EmptyState, Input, PageHeader, Toggle } from '../components/ui';
import { PreviewModeNotice, TabNav } from '../components/business';
import { useListParams } from '../lib/useListParams';
import { errorMessage, useMarketingQuery, useRemindersPreviewQuery, useRunRemindersMutation, useSaveAutomationsMutation } from '../lib/api';
import { fmtDateTime } from '../lib/format';

const STATUS = { draft: 'Draft', scheduled: 'Scheduled', sending: 'Sending now', sent: 'Sent' };

function Campaigns({ data }) {
  if (!data.campaigns.length) {
    return (
      <EmptyState icon={Megaphone} title="No campaigns yet" action={<Link className="btn-primary" to="/app/marketing/campaigns/new"><Plus className="h-4 w-4" /> Write a campaign</Link>}>
        Email a group of customers at once: ant season, wasp season, winter rodent-proofing.
      </EmptyState>
    );
  }
  return (
    <ul className="card divide-y divide-white/5 overflow-hidden">
      {data.campaigns.map((c) => {
        const { sent = 0, simulated = 0, failed = 0, skipped = 0 } = c.stats;
        const parts = [sent && `${sent} sent`, simulated && `${simulated} not delivered (preview)`, failed && `${failed} failed`, skipped && `${skipped} skipped`].filter(Boolean);
        return (
          <li key={c.id}>
            <Link to={`/app/marketing/campaigns/${c.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-white/[0.03]">
              <div className="min-w-0"><div className="font-medium">{c.name}</div><div className="truncate text-sm text-fog-400">{c.subject || 'No subject yet'}</div></div>
              <div className="text-sm text-fog-400 sm:text-right"><div className="text-fog-100">{c.status === 'sent' && failed && !sent && !simulated ? 'Not delivered' : STATUS[c.status]}{c.status === 'scheduled' && ` for ${fmtDateTime(c.scheduledFor)}`}{c.sentAt && ` ${fmtDateTime(c.sentAt)}`}</div>{parts.length > 0 && <div>{parts.join(', ')}</div>}</div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Num({ value, onChange, label, max }) {
  return <Input type="number" min="1" max={max} required aria-label={label} className="mx-1 inline-block w-20 px-2 py-1.5 text-center" value={value} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} />;
}

function Reminders({ data }) {
  const [a, setA] = useState(data.automations);
  const [overdueText, setOverdueText] = useState(data.automations.invoiceOverdue.days.join(', '));
  const [save, { isLoading }] = useSaveAutomationsMutation();
  const [run, { isLoading: running }] = useRunRemindersMutation();
  const { data: preview } = useRemindersPreviewQuery();
  const [confirm, setConfirm] = useState(false);
  useEffect(() => { setA(data.automations); setOverdueText(data.automations.invoiceOverdue.days.join(', ')); }, [data.automations]);
  const [daysError, setDaysError] = useState(false);
  const set = (k, patch) => setA({ ...a, [k]: { ...a[k], ...patch } });

  const submit = async (e) => {
    e.preventDefault();
    const days = [...new Set(overdueText.split(/[\s,]+/).filter(Boolean).map(Number))];
    if (!days.length || days.length > 5 || days.some((d) => !Number.isInteger(d) || d < 1 || d > 120)) return setDaysError(true);
    setDaysError(false);
    try {
      await save({ ...a, invoiceOverdue: { ...a.invoiceOverdue, days: days.sort((x, y) => x - y) } }).unwrap();
      toast.success('Reminders saved');
    } catch (err) {
      toast.error(errorMessage(err), { duration: 7000 });
    }
    return undefined;
  };
  const sendNow = async () => {
    setConfirm(false);
    try {
      const r = await run().unwrap();
      toast.success(r.queued ? `${r.queued} reminder${r.queued === 1 ? '' : 's'} on the way` : 'Nothing was due');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const rows = [
    ['invoiceDueSoon', 'Invoice due soon', <>Email <Num label="Days before due" max={14} value={a.invoiceDueSoon.days} onChange={(days) => set('invoiceDueSoon', { days })} /> days before the due date</>],
    ['invoiceOverdue', 'Invoice past due', <>Email this many days after the due date: <Input aria-label="Days after due" className="mx-1 inline-block w-32 px-2 py-1.5" value={overdueText} onChange={(e) => { setOverdueText(e.target.value); setDaysError(false); }} invalid={daysError} />{daysError && <span role="alert" className="block text-xs text-pest-400">Use up to five whole numbers from 1 to 120, like 3, 10, 21</span>}</>],
    ['followUp', 'Follow-up visit coming up', <>Email <Num label="Days before visit" max={14} value={a.followUp.days} onChange={(days) => set('followUp', { days })} /> days before a follow-up set on a service record</>],
    ['serviceDue', 'Time for another service', <>Email <Num label="Months since service" max={24} value={a.serviceDue.months} onChange={(months) => set('serviceDue', { months })} /> months after their last service. Goes only to customers with marketing consent.</>],
  ];
  return (
    <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <form onSubmit={submit} className="card self-start p-6">
        <h2 className="font-display font-semibold">Send automatically</h2>
        <p className="mt-1 text-sm text-fog-400">Goes out between 9:00 and 17:00 your time. Each reminder is sent once, and stops when the invoice is paid.</p>
        <div className="mt-5 divide-y divide-white/5">
          {rows.map(([k, label, text]) => (
            <div key={k} className="py-4"><Toggle label={label} checked={a[k].enabled} onChange={(enabled) => set(k, { enabled })} /><div className={`mt-2 pr-14 text-sm leading-9 text-fog-300 `}>{text}</div></div>
          ))}
        </div>
        <button className="btn-primary mt-4" disabled={isLoading}>Save reminders</button>
      </form>
      <section className="self-start">
        <div className="mb-3 flex items-center justify-between gap-3"><h2 className="font-display font-semibold">Going out next</h2>{preview?.items.length > 0 && <button className="btn-ghost" disabled={running} onClick={() => setConfirm(true)}><Send className="h-4 w-4" /> Send now</button>}</div>
        {!preview ? <BugSpinner label="Checking" /> : preview.items.length ? (
          <ul className="card divide-y divide-white/5">
            {preview.items.map((m, i) => (
              <li key={i}><details><summary className="cursor-pointer px-5 py-3.5 text-sm"><span className="font-medium">{m.customer}</span><span className="block truncate text-fog-400">{m.subject}</span></summary><p className="px-5 pb-4 text-sm break-words whitespace-pre-line text-fog-300">{m.body}</p></details></li>
            ))}
          </ul>
        ) : <p className="card px-5 py-8 text-center text-sm text-fog-400">Nothing is due right now. Saved reminders appear here before they go out.</p>}
      </section>
      <ConfirmModal open={confirm} onClose={() => setConfirm(false)} danger={false} title="Send these reminders now?" confirmLabel={`Send ${preview?.items.length || 0} now`} busy={running} onConfirm={sendNow}>They go out right away instead of waiting for business hours.</ConfirmModal>
    </div>
  );
}

export default function Marketing() {
  const [params, setParam] = useListParams();
  const tab = params.get('tab') || '';
  const { data, isLoading, error } = useMarketingQuery(undefined, { pollingInterval: 20_000 });
  if (isLoading) return <BugSpinner label="Loading marketing" />;
  if (error) return <p role="alert" className="text-pest-400">{errorMessage(error)}</p>;
  return (
    <div>
      <PageHeader title="Marketing & reminders" actions={<Link className="btn-primary" to="/app/marketing/campaigns/new"><Plus className="h-4 w-4" /> New campaign</Link>}>
        {data.reachable} of {data.total} customers can get marketing email{data.unsubscribed > 0 && `, ${data.unsubscribed} unsubscribed`}.
      </PageHeader>
      <PreviewModeNotice live={data.emailLive} />
      {!data.hasAddress && <p className="mb-5 rounded-xl border border-amber-glow/25 bg-amber-glow/5 px-4 py-3 text-sm text-fog-300">Add your mailing address in <Link className="text-sentry-400 underline" to="/app/settings">Settings</Link> before sending a campaign. Canadian law requires it on marketing email.</p>}
      <TabNav label="Marketing sections" value={tab} onChange={(v) => setParam('tab', v)} tabs={[['', 'Campaigns'], ['reminders', 'Automatic reminders']]} />
      <div className="mt-5">{tab === 'reminders' ? <Reminders data={data} /> : <Campaigns data={data} />}</div>
    </div>
  );
}
