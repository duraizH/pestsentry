import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { FlaskConical, Send, Trash2 } from 'lucide-react';
import { BugSpinner, ConfirmModal, Field, Input, Modal, Select, Textarea } from '../components/ui';
import { BackLink, PreviewModeNotice } from '../components/business';
import { errorMessage, useAudienceQuery, useCampaignActionMutation, useDeleteCampaignMutation, useMarketingQuery, useSaveCampaignMutation } from '../lib/api';
import { todayInput } from '../lib/money';
import { CUSTOMER_STATUS, CUSTOMER_TYPES, fmtDateTime } from '../lib/format';

const IDEAS = [
  ['Ant season', 'Ants on the move? We can help', 'Hi {{first_name}},\n\nWarm weather brings carpenter ants out to look for damp wood. A spring inspection finds nests before they do damage.\n\nReply to this email or call {{company_phone}} to book.\n\n{{company_name}}'],
  ['Rodent-proofing', 'Keep mice out this winter', 'Hi {{first_name}},\n\nMice look for a warm place to live as the nights get cold. We can find and seal the gaps they use.\n\nReply to this email or call {{company_phone}} for a fall inspection.\n\n{{company_name}}'],
  ['Wasp nests', 'Spotted a wasp nest?', 'Hi {{first_name}},\n\nWasp nests grow quickly in July and August. Please do not try to remove one yourself.\n\nReply to this email or call {{company_phone}} and we will deal with it safely.\n\n{{company_name}}'],
];
const blank = { name: '', subject: '', body: '', segment: { type: '', status: 'active', tag: '', notServicedMonths: 0 } };

export default function CampaignForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, org } = useSelector((s) => s.auth);
  const { data, isLoading, isFetching } = useMarketingQuery();
  const saved = data?.campaigns.find((c) => c.id === id);
  const [form, setForm] = useState(id ? null : blank);
  const [save, { isLoading: saving }] = useSaveCampaignMutation();
  const [act, { isLoading: acting }] = useCampaignActionMutation();
  const [del, { isLoading: deleting }] = useDeleteCampaignMutation();
  const [modal, setModal] = useState(null);
  const [when, setWhen] = useState('');
  const bodyRef = useRef(null);

  useEffect(() => {
    if (saved && !form) setForm({ name: saved.name, subject: saved.subject || '', body: saved.body || '', segment: { ...blank.segment, ...saved.segment } });
  }, [saved, form]);
  const { data: audience } = useAudienceQuery(form?.segment, { skip: !form });

  if (isLoading) return <BugSpinner label="Loading campaign" />;
  if (id && !saved && isFetching) return <BugSpinner label="Loading campaign" />;
  if (id && !saved) return <><BackLink to="/app/marketing">Marketing</BackLink><p role="alert" className="text-pest-400">Campaign not found</p></>;
  if (!form) return <BugSpinner />;

  const locked = !!saved && saved.status !== 'draft';
  const setSeg = (patch) => setForm({ ...form, segment: { ...form.segment, ...patch } });
  const sample = { first_name: 'Jane', customer_name: 'Jane Doe', company_name: org.name, company_phone: org.phone || '[add your phone in Settings]', last_service_date: 'March 3, 2026' };
  const fill = (s) => s.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, t) => sample[t] ?? m);

  const persist = async () => {
    const r = await save({ id, ...form }).unwrap();
    if (!id) navigate(`/app/marketing/campaigns/${r.id}`, { replace: true });
    return r.id;
  };
  const guard = (fn) => async (e) => {
    e?.preventDefault();
    try {
      await fn();
    } catch (err) {
      toast.error(errorMessage(err), { duration: 7000 });
    }
  };
  const onSave = guard(async () => { await persist(); toast.success('Draft saved'); });
  const onTest = guard(async () => {
    const r = await act({ id: await persist(), action: 'test' }).unwrap();
    if (r.status === 'sent') toast.success(`Test sent to ${r.to}`);
    else if (r.status === 'simulated') toast('Test saved in Messages. Not delivered: no mail server is connected.');
    else toast.error(r.error || 'The test did not go out');
  });
  const onSend = guard(async () => {
    if (when && new Date(when) <= new Date()) throw new Error('That time has already passed. Choose a later one, or leave it empty to send now.');
    try {
      const cid = await persist();
      await act({ id: cid, action: 'send', body: when ? { scheduledFor: new Date(when).toISOString() } : {} }).unwrap();
      toast.success(when ? 'Campaign scheduled' : 'Campaign is going out');
      navigate('/app/marketing');
    } finally {
      setModal(null);
    }
  });
  const insert = (tag) => {
    const el = bodyRef.current?.querySelector('textarea');
    const at = el?.selectionStart ?? form.body.length;
    setForm({ ...form, body: `${form.body.slice(0, at)}{{${tag}}}${form.body.slice(el?.selectionEnd ?? at)}` });
    el?.focus();
  };
  const ready = form.name && form.subject && form.body;

  return (
    <div>
      <BackLink to="/app/marketing">Marketing</BackLink>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">{id ? saved.name : 'New campaign'}</h1>
        {locked && saved.status === 'scheduled' && <button className="btn-ghost" disabled={acting} onClick={guard(async () => { await act({ id, action: 'cancel' }).unwrap(); toast.success('Back to draft'); })}>Cancel scheduled send</button>}
        {locked && saved.stats.failed > 0 && <button className="btn-ghost" disabled={acting} onClick={guard(async () => { await act({ id, action: 'retry' }).unwrap(); toast.success('Trying the failed ones again'); })}>Try {saved.stats.failed} failed again</button>}
        {!locked && id && <button className="btn text-fog-400 hover:text-pest-400" onClick={() => setModal('delete')}><Trash2 className="h-4 w-4" /> Delete</button>}
      </div>
      <PreviewModeNotice live={data.emailLive} />
      {locked && (
        <p className="mb-5 rounded-xl bg-white/5 px-4 py-3 text-sm text-fog-300">
          {saved.status === 'scheduled' ? `Scheduled for ${fmtDateTime(saved.scheduledFor)}, to about ${saved.recipients} people.` : `${saved.status === 'sent' ? 'Finished' : 'Sending'}. ${saved.recipients} people: ${Object.entries(saved.stats).map(([k, n]) => `${n} ${k === 'simulated' ? 'not delivered (preview)' : k}`).join(', ') || 'starting'}.`}
        </p>
      )}
      <form onSubmit={onSave} className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <fieldset disabled={locked} className="min-w-0 space-y-6">
          <section className="card space-y-4 p-6">
            {!locked && <div className="flex flex-wrap items-center gap-2 text-sm"><span className="text-fog-400">Start from</span>{IDEAS.map(([n, subject, body]) => <button key={n} type="button" className="btn-ghost px-3 py-1.5" onClick={() => {
              const mine = form.body.trim() && !IDEAS.some((i) => i[2] === form.body);
              if (!mine || window.confirm('Replace what you wrote?')) setForm({ ...form, name: form.name || n, subject, body });
            }}>{n}</button>)}</div>}
            <Field label="Campaign name" hint="Only you see this" required><Input required maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Subject"><Input maxLength={200} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></Field>
            <div ref={bodyRef}>
              <Field label="Message"><Textarea className="min-h-56" maxLength={10000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
              {!locked && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-fog-400">Insert {data.mergeTags.map((t) => <button key={t.tag} type="button" className="rounded-lg bg-white/5 px-2 py-1 text-fog-300 hover:bg-white/10" onClick={() => insert(t.tag)}>{t.label}</button>)}</div>}
            </div>
          </section>
          <section className="card p-6">
            <h2 className="mb-4 font-display font-semibold">Who gets it</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Customer type"><Select value={form.segment.type} onChange={(e) => setSeg({ type: e.target.value })}><option value="">Everyone</option>{Object.entries(CUSTOMER_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Status"><Select value={form.segment.status} onChange={(e) => setSeg({ status: e.target.value })}><option value="">Any status</option>{Object.entries(CUSTOMER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
              <Field label="Tag"><Select value={form.segment.tag} onChange={(e) => setSeg({ tag: e.target.value })}><option value="">Any tag</option>{[...new Set([...data.segmentTags, form.segment.tag].filter(Boolean))].map((t) => <option key={t}>{t}</option>)}</Select></Field>
              <Field label="Last service"><Select value={form.segment.notServicedMonths} onChange={(e) => setSeg({ notServicedMonths: Number(e.target.value) })}><option value={0}>Any time</option>{[3, 6, 12].map((n) => <option key={n} value={n}>More than {n} months ago</option>)}</Select></Field>
            </div>
            {audience && !locked && (
              <p className="mt-5 text-sm" aria-live="polite">
                <strong className="font-semibold">{audience.count} {audience.count === 1 ? 'person' : 'people'}</strong> will get this{audience.sample.length > 0 && `, including ${audience.sample.slice(0, 3).join(', ')}`}.
                {audience.excluded > 0 && <span className="text-fog-400"> {audience.excluded} left out: no email, no consent, or unsubscribed.</span>}
              </p>
            )}
          </section>
        </fieldset>
        <aside className="min-w-0">
          <div className="lg:sticky lg:top-6">
            <h2 className="mb-3 font-display font-semibold">Preview</h2>
            <div className="overflow-hidden rounded-xl bg-white text-neutral-900" style={{ colorScheme: 'light' }}>
              <div className="border-b border-neutral-200 px-5 py-3 text-sm"><div className="font-semibold break-words">{fill(form.subject) || 'Subject'}</div><div className="text-neutral-500">From {org.name}</div></div>
              <div className="min-h-40 px-5 py-5 text-sm leading-relaxed break-words whitespace-pre-line">{fill(form.body) || <span className="text-neutral-500">Your message will appear here.</span>}</div>
              <div className="border-t border-neutral-200 px-5 py-3 text-xs text-neutral-500">{org.name}<br />{org.address || <span className="text-red-700">Mailing address missing</span>}<br /><span className="underline">Unsubscribe</span></div>
            </div>
            {!locked && (
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="btn-ghost" disabled={saving}>Save draft</button>
                <button type="button" className="btn-ghost" disabled={!ready || saving || acting} onClick={onTest}><FlaskConical className="h-4 w-4" /> Send me a test</button>
                <button type="button" className="btn-primary" disabled={!ready || !audience?.count} onClick={() => setModal('send')}><Send className="h-4 w-4" /> Send</button>
              </div>
            )}
            {!locked && <p className="mt-2 text-xs text-fog-400">Tests go to {user.email}.</p>}
          </div>
        </aside>
      </form>

      <Modal open={modal === 'send'} onClose={() => setModal(null)} title={`Send to ${audience?.count} ${audience?.count === 1 ? 'person' : 'people'}?`}
        footer={<><button className="btn-ghost" data-autofocus onClick={() => setModal(null)}>Not yet</button><button className="btn-primary" disabled={acting || saving} onClick={onSend}>{when ? 'Schedule campaign' : 'Send campaign'}</button></>}>
        <p className="mb-4 text-sm text-fog-300">Once it starts, a campaign cannot be recalled. Consent is checked again for each person as it goes out.</p>
        <Field label="Send later (optional)" hint="Leave empty to send now"><Input type="datetime-local" min={`${todayInput()}T00:00`} value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
      </Modal>
      <ConfirmModal open={modal === 'delete'} onClose={() => setModal(null)} title="Delete this draft?" confirmLabel="Delete draft" busy={deleting} onConfirm={guard(async () => { navigate('/app/marketing', { replace: true }); await del(id).unwrap(); toast.success('Draft deleted'); })}>It has not been sent to anyone.</ConfirmModal>
    </div>
  );
}
