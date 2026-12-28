import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import {
  AlertTriangle, ArrowLeft, Ban, Check, Clock, FileText, History, Lock, MapPin, Pencil, ReceiptText, RefreshCw, ShieldCheck, Sparkles, Trash2,
} from 'lucide-react';
import { ActivityBadge, BugSpinner, Modal, StatusBadge, Textarea } from '../components/ui';
import {
  errorMessage, useDeleteRecordMutation, useRecordQuery, useSaveRecordMutation, useSummarizeMutation, useVoidRecordMutation,
} from '../lib/api';
import { selectIsAdmin } from '../lib/authSlice';
import { SERVICE_TYPES, VISIT_TYPES, fmtAddress, fmtDate, fmtDateTime } from '../lib/format';

function Section({ title, children, action }) {
  return (
    <section className="card p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-display font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function KV({ k, v, mono }) {
  return (
    <div>
      <dt className="mono-label mb-1">{k}</dt>
      <dd className={`text-sm ${mono ? 'font-mono' : ''} ${v ? 'text-fog-100' : 'text-fog-400'}`}>{v || '—'}</dd>
    </div>
  );
}

function SummaryPanel({ record }) {
  const [summarize, { isLoading }] = useSummarizeMutation();
  const [save, { isLoading: saving }] = useSaveRecordMutation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const n = record.narrative || {};
  const has = !!n.summary;
  const isVoid = record.status === 'void';

  const run = async (regenerate = false) => {
    try {
      const res = await summarize({ id: record.id, regenerate }).unwrap();
      toast.success(res.cached ? 'Loaded saved summary (no AI credit used)' : 'Summary written');
    } catch (err) {
      toast.error(errorMessage(err), { duration: 6000 });
    }
  };

  const saveEdit = async () => {
    const body = { narrative: { summary: draft } };
    if (record.status === 'completed') body.amendmentReason = 'Edited AI summary text';
    try {
      await save({ id: record.id, body }).unwrap();
      setEditing(false);
      toast.success('Summary updated');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <section className="card relative overflow-hidden p-5 sm:p-6">
      <div className="pointer-events-none absolute -top-24 -right-24 h-56 w-56 rounded-full bg-lime-glow/10 blur-3xl" />
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-display font-semibold">
          <Sparkles className="h-4 w-4 text-lime-glow" /> Customer summary
        </h2>
        {has && !editing && !isVoid && (
          <div className="flex gap-1">
            <button className="rounded-lg p-2 text-fog-400 hover:bg-white/5 hover:text-fog-100" onClick={() => { setDraft(n.summary); setEditing(true); }} title="Edit text" aria-label="Edit summary">
              <Pencil className="h-4 w-4" />
            </button>
            <button className="rounded-lg p-2 text-fog-400 hover:bg-white/5 hover:text-fog-100 disabled:opacity-40" disabled={isLoading} onClick={() => run(true)} title="Regenerate (uses an AI credit, limited per record)" aria-label="Regenerate summary">
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        )}
      </div>

      {editing ? (
        <div>
          <Textarea className="min-h-36" maxLength={1500} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="mt-3 flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setEditing(false)}>Cancel</button>
            <button className="btn-primary" disabled={saving} onClick={saveEdit}>Save</button>
          </div>
        </div>
      ) : has ? (
        <div className="space-y-4 text-sm leading-relaxed">
          <p className="text-fog-100">{n.summary}</p>
          {n.findings?.length > 0 && (
            <div>
              <div className="mono-label mb-1.5">Findings</div>
              <ul className="space-y-1">{n.findings.map((f) => <li key={f} className="flex gap-2 text-fog-200"><span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-sentry-400" />{f}</li>)}</ul>
            </div>
          )}
          {n.recommendations?.length > 0 && (
            <div>
              <div className="mono-label mb-1.5">Recommendations</div>
              <ul className="space-y-1">{n.recommendations.map((f) => <li key={f} className="flex gap-2 text-fog-200"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sentry-400" />{f}</li>)}</ul>
            </div>
          )}
          {n.customerNote && <p className="rounded-xl bg-amber-glow/5 p-3 text-amber-glow ring-1 ring-amber-glow/20">{n.customerNote}</p>}
          <div className="text-xs text-fog-400">
            {n.editedByUser ? 'Edited by hand' : `Generated ${fmtDateTime(n.generatedAt)}`}
          </div>
        </div>
      ) : (
        <div className="text-center">
          <p className="mx-auto max-w-sm text-sm text-fog-400">
            Turn this record into a short plain-English summary for the customer: findings, what was done, and how to prevent a return.
          </p>
          <button className="btn-primary mt-4" disabled={isLoading || isVoid} onClick={() => run(false)}>
            {isLoading ? <><RefreshCw className="h-4 w-4 animate-spin" /> Writing…</> : <><Sparkles className="h-4 w-4" /> Write summary</>}
          </button>
          <p className="mt-3 text-xs text-fog-400">Uses 1 AI credit. Customer names and addresses are never sent.</p>
        </div>
      )}
    </section>
  );
}

export default function RecordView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isAdmin = useSelector(selectIsAdmin);
  const { data: r, isLoading, error } = useRecordQuery(id);
  const [del] = useDeleteRecordMutation();
  const [voidRecord, { isLoading: voiding }] = useVoidRecordMutation();
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [photo, setPhoto] = useState(null);

  if (isLoading) return <BugSpinner label="Loading record" />;
  if (error) return <p className="text-pest-400">{errorMessage(error, 'Record not found')}</p>;

  const remove = async () => {
    if (!window.confirm(`Delete draft ${r.jobNumber}? This cannot be undone.`)) return;
    try {
      await del(r.id).unwrap();
      toast.success('Draft deleted');
      navigate('/app/records');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const doVoid = async () => {
    try {
      await voidRecord({ id: r.id, reason: voidReason }).unwrap();
      setVoidOpen(false);
      toast.success('Record voided');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const c = r.compliance;

  return (
    <div className="animate-fade-up">
      <Link to="/app/records" className="mb-3 inline-flex items-center gap-1 text-sm text-fog-400 hover:text-fog-100">
        <ArrowLeft className="h-4 w-4" /> All records
      </Link>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm text-fog-300">{r.jobNumber}</span>
            <StatusBadge status={r.status} />
            <ActivityBadge level={r.service?.activityLevel} />
          </div>
          <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">
            {(r.service?.targetPests || []).join(', ') || 'Service record'}
          </h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-fog-400">
            <MapPin className="h-4 w-4" /> {fmtAddress(r.site) || 'No address'} · {fmtDate(r.service?.date)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/app/records/${r.id}/report`} className="btn-primary"><FileText className="h-4 w-4" /> Report / PDF</Link>
          {isAdmin && r.status === 'completed' && <Link to={`/app/invoices/new?record=${r.id}`} className="btn-ghost"><ReceiptText className="h-4 w-4" /> Create invoice</Link>}
          {r.status !== 'void' && (
            <Link to={`/app/records/${r.id}/edit`} className="btn-ghost">
              {r.status === 'completed' ? <><Lock className="h-4 w-4" /> Amend</> : <><Pencil className="h-4 w-4" /> Edit / complete</>}
            </Link>
          )}
          {r.status === 'draft' && <button className="btn-danger" onClick={remove}><Trash2 className="h-4 w-4" /> Delete</button>}
          {isAdmin && r.status !== 'void' && <button className="btn-danger" onClick={() => setVoidOpen(true)}><Ban className="h-4 w-4" /> Void</button>}
        </div>
      </div>

      {r.status === 'void' && (
        <div className="mb-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm text-fog-300">
          Voided {fmtDateTime(r.voided?.at)}: {r.voided?.reason}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <SummaryPanel record={r} />

          <Section title="Site & customer">
            <dl className="grid gap-4 sm:grid-cols-3">
              <KV k="Property" v={SERVICE_TYPES[r.serviceType]} />
              <KV k="Premises" v={r.premisesDescription} />
              <KV k="Visit" v={VISIT_TYPES[r.service?.visitType]} />
              <KV k="Customer" v={isAdmin && r.customerId ? <Link className="text-sentry-300 underline" to={`/app/customers/${r.customerId}`}>{r.customer?.name || 'Open customer'}</Link> : r.customer?.name} />
              <KV k="Phone" v={r.customer?.phone} />
              <KV k="Email" v={r.customer?.email} />
              <KV k="Time" v={[r.service?.startTime, r.service?.endTime].filter(Boolean).join(' – ')} mono />
              <KV k="Technician" v={r.applicator?.name || r.technician?.name} />
              <KV k="GPS" v={r.site?.lat != null ? `${r.site.lat}, ${r.site.lng}` : ''} mono />
            </dl>
          </Section>

          <Section title="Inspection">
            <dl className="grid gap-4 sm:grid-cols-2">
              <KV k="Findings" v={r.service?.observations} />
              <KV k="Conducive conditions" v={r.service?.conduciveConditions} />
            </dl>
          </Section>

          <Section title="Treatment">
            {r.applications?.length ? (
              <div className="space-y-3">
                {r.applications.map((a, i) => (
                  <div key={i} className="rounded-xl border border-white/5 bg-ink-950/40 p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="font-medium">{a.productName}</div>
                      <span className="chip bg-white/5 font-mono text-fog-300">PCP {a.pcpNumber || '—'}</span>
                    </div>
                    <dl className="mt-3 grid gap-3 sm:grid-cols-4">
                      <KV k="Amount" v={a.amount != null ? `${a.amount} ${a.unit || ''}` : ''} mono />
                      <KV k="Concentration" v={a.concentration} />
                      <KV k="Method" v={a.method} />
                      <KV k="Active ingredient" v={a.activeIngredient} />
                    </dl>
                    <div className="mt-3"><KV k="Placed at" v={a.locations} /></div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-fog-400">No products applied.</p>
            )}
            {r.nonChemical?.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {r.nonChemical.map((m) => <span key={m} className="chip bg-sentry-400/10 text-sentry-300">{m}</span>)}
              </div>
            )}
          </Section>

          <Section title="Aftercare">
            <dl className="grid gap-4 sm:grid-cols-2">
              <KV k="Re-entry interval" v={r.customerPrecautions?.reentryInterval} />
              <KV k="Precautions given" v={r.customerPrecautions?.instructions} />
              <KV k="Follow-up" v={r.followUp?.required ? `${fmtDate(r.followUp.date)} ${r.followUp.notes || ''}` : 'Not required'} />
              <KV k="Notes" v={r.notes} />
            </dl>
          </Section>

          {r.photos?.length > 0 && (
            <Section title={`Photos (${r.photos.length})`}>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                {r.photos.map((p) => (
                  <button key={p.path} onClick={() => setPhoto(p.url)} className="aspect-square overflow-hidden rounded-xl ring-1 ring-white/10 transition hover:ring-sentry-400/50">
                    <img src={p.url} alt="Service photo" loading="lazy" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            </Section>
          )}
        </div>

        <aside className="space-y-4">
          <section className={`card p-5 ${c.ok ? '' : 'border-amber-glow/25'}`}>
            <div className="mb-3 flex items-center gap-2">
              {c.ok ? <ShieldCheck className="h-5 w-5 text-sentry-400" /> : <AlertTriangle className="h-5 w-5 text-amber-glow" />}
              <h2 className="font-display font-semibold">{c.ok ? 'Meets province requirements' : 'Missing required details'}</h2>
            </div>
            <p className="text-xs text-fog-400">{c.rules.name}: {c.rules.authority}</p>
            {!c.ok && (
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-fog-300">
                {c.missing.map((m) => <li key={m.path}>{m.label}</li>)}
              </ul>
            )}
            {c.warnings.length > 0 && (
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer text-fog-400">{c.warnings.length} suggestion{c.warnings.length > 1 ? 's' : ''}</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-fog-400">{c.warnings.map((w) => <li key={w.path}>{w.label}</li>)}</ul>
              </details>
            )}
            {r.status === 'completed' && (
              <div className="mt-4 space-y-1 border-t border-white/5 pt-3 text-xs text-fog-400">
                <div className="flex items-center gap-1.5"><Lock className="h-3.5 w-3.5 text-sentry-400" /> Completed {fmtDateTime(r.completedAt)}</div>
                <div className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> Retained until {fmtDate(r.retainUntil)}</div>
              </div>
            )}
          </section>

          <section className="card p-5">
            <h2 className="mb-3 font-display font-semibold">Customer acknowledgement</h2>
            {r.signature?.signedAt ? (
              <>
                {r.signature.image && <img src={r.signature.image} alt="Customer signature" className="w-full rounded-lg bg-white" />}
                <p className="mt-2 text-xs text-fog-400">{r.signature.name || 'Customer'} · {fmtDateTime(r.signature.signedAt)}</p>
              </>
            ) : (
              <p className="text-sm text-fog-400">Not signed.</p>
            )}
          </section>

          {r.amendments?.length > 0 && (
            <section className="card p-5">
              <h2 className="mb-3 font-display font-semibold">Amendments</h2>
              <ul className="space-y-3 text-sm">
                {r.amendments.map((a, i) => (
                  <li key={i} className="border-l-2 border-amber-glow/40 pl-3">
                    <div className="text-fog-100">{a.reason}</div>
                    <div className="text-xs text-fog-400">{a.byName} · {fmtDateTime(a.at)} · {a.fields.join(', ')}</div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {r.audit?.length > 0 && (
            <section className="card p-5">
              <h2 className="mb-3 flex items-center gap-2 font-display font-semibold"><History className="h-4 w-4 text-fog-400" /> History</h2>
              <ul className="space-y-2.5 text-xs">
                {r.audit.map((e) => (
                  <li key={e._id} className="flex gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-fog-400" />
                    <div>
                      <span className="text-fog-200">{e.action.replace('.', ' ').replace('_', ' ')}</span>
                      <span className="text-fog-400"> · {e.actorName} · {fmtDateTime(e.createdAt)}</span>
                      {e.summary && e.action !== 'record.created' && <div className="text-fog-400">{e.summary}</div>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>

      <Modal open={!!photo} onClose={() => setPhoto(null)} title="Photo" wide>
        {photo && <img src={photo} alt="Service photo" className="max-h-[70vh] w-full rounded-xl object-contain" />}
      </Modal>

      <Modal
        open={voidOpen}
        onClose={() => setVoidOpen(false)}
        title={`Void ${r.jobNumber}?`}
        footer={
          <>
            <button className="btn-ghost" onClick={() => setVoidOpen(false)}>Cancel</button>
            <button className="btn-danger" disabled={voidReason.trim().length < 5 || voiding} onClick={doVoid}>Void record</button>
          </>
        }
      >
        <p className="mb-3 text-sm text-fog-400">The record stays on file for the retention period but is marked void and can no longer be changed.</p>
        <Textarea data-autofocus value={voidReason} onChange={(e) => setVoidReason(e.target.value)} placeholder="Reason (at least 5 characters)" />
      </Modal>
    </div>
  );
}
