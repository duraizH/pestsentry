import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, MapPin, Plus, ScrollText, Search, Sparkles } from 'lucide-react';
import { ActivityBadge, BugSpinner, EmptyState, PageHeader, StatusBadge } from '../components/ui';
import { useRecordsQuery } from '../lib/api';
import { fmtDate } from '../lib/format';

const TABS = [
  ['', 'All'],
  ['draft', 'Drafts'],
  ['completed', 'Completed'],
  ['void', 'Void'],
];

export default function Records() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || '';
  const page = Number(params.get('page') || 1);
  const [q, setQ] = useState(params.get('q') || '');

  // Debounce search typing into the URL.
  useEffect(() => {
    const t = setTimeout(() => {
      const next = new URLSearchParams(params);
      if (q) next.set('q', q);
      else next.delete('q');
      if ((params.get('q') || '') !== q) {
        next.delete('page');
        setParams(next, { replace: true });
      }
    }, 300);
    return () => clearTimeout(t);
  }, [q, params, setParams]);

  const query = { page, limit: 20, ...(status && { status }), ...(params.get('q') && { q: params.get('q') }) };
  const { data, isFetching, isLoading } = useRecordsQuery(query);

  const setParam = (k, v) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k !== 'page') next.delete('page');
    setParams(next);
  };

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Records"
        title="Service records"
        actions={<Link to="/app/records/new" className="btn-primary"><Plus className="h-4 w-4" /> New record</Link>}
      >
        Every visit, locked once completed and kept for your province's retention period.
      </PageHeader>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1 rounded-xl border border-white/5 bg-ink-850 p-1">
          {TABS.map(([v, l]) => (
            <button
              key={v}
              onClick={() => setParam('status', v)}
              className={`rounded-lg px-3 py-1.5 text-sm transition ${status === v ? 'bg-white/10 text-fog-100' : 'text-fog-400 hover:text-fog-100'}`}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="relative sm:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-fog-400" />
          <input className="input pl-9" placeholder="Job #, customer, street, pest…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {isLoading ? (
        <BugSpinner label="Loading records" />
      ) : !data?.items.length ? (
        <EmptyState
          icon={ScrollText}
          title={params.get('q') || status ? 'No matching records' : 'No service records yet'}
          action={<Link to="/app/records/new" className="btn-primary"><Plus className="h-4 w-4" /> Document a job</Link>}
        >
          {params.get('q') || status ? 'Try a different search or filter.' : 'Your first record takes about two minutes.'}
        </EmptyState>
      ) : (
        <div className={`card divide-y divide-white/5 overflow-hidden transition ${isFetching ? 'opacity-70' : ''}`}>
          {data.items.map((r) => (
            <Link key={r.id} to={`/app/records/${r.id}`} className="group grid gap-2 px-5 py-4 transition hover:bg-white/[0.03] sm:grid-cols-[1fr_auto] sm:items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-fog-400">{r.jobNumber}</span>
                  <StatusBadge status={r.status} />
                  <ActivityBadge level={r.service?.activityLevel} />
                  {r.hasSummary && <Sparkles className="h-3.5 w-3.5 text-lime-glow" aria-label="Has AI summary" />}
                </div>
                <div className="mt-1 truncate font-medium group-hover:text-sentry-300">
                  {(r.service?.targetPests || []).join(', ') || 'No pest recorded'}
                  {r.customer?.name && <span className="text-fog-400"> · {r.customer.name}</span>}
                </div>
                <div className="mt-0.5 flex items-center gap-1 truncate text-xs text-fog-400">
                  <MapPin className="h-3 w-3 shrink-0" />
                  {[r.site?.street, r.site?.city].filter(Boolean).join(', ') || 'No address'}
                </div>
              </div>
              <div className="flex items-center gap-4 text-sm text-fog-400 sm:text-right">
                <div>
                  <div className="text-fog-200">{fmtDate(r.service?.date || r.createdAt)}</div>
                  <div className="text-xs">{r.technician?.name}</div>
                </div>
                <ChevronRight className="hidden h-4 w-4 sm:block" />
              </div>
            </Link>
          ))}
        </div>
      )}

      {data && data.pages > 1 && (
        <div className="mt-4 flex items-center justify-between text-sm text-fog-400">
          <span>{data.total} records</span>
          <div className="flex items-center gap-2">
            <button className="btn-ghost px-2.5 py-1.5" disabled={page <= 1} onClick={() => setParam('page', String(page - 1))} aria-label="Previous page">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-mono">{page} / {data.pages}</span>
            <button className="btn-ghost px-2.5 py-1.5" disabled={page >= data.pages} onClick={() => setParam('page', String(page + 1))} aria-label="Next page">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
