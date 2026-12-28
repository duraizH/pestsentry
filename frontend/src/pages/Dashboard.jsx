import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { ArrowRight, CalendarClock, CheckCircle2, FilePen, FlaskConical, PartyPopper, Plus, ReceiptText, ScrollText, Sparkles, Users } from 'lucide-react';
import { BugSpinner, PageHeader } from '../components/ui';
import { useInvoicesQuery, useMeQuery, useStatsQuery } from '../lib/api';
import { selectIsAdmin } from '../lib/authSlice';
import { money } from '../lib/money';
import { fmtDate } from '../lib/format';

function Tile({ icon: Icon, label, value, sub, tone = 'text-sentry-400' }) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <span className="text-sm text-fog-400">{label}</span>
        <Icon className={`h-4 w-4 ${tone}`} />
      </div>
      <div className="mt-3 font-display text-3xl font-semibold">{value}</div>
      {sub && <div className="mt-1 text-xs text-fog-400">{sub}</div>}
    </div>
  );
}

function MonthlyBars({ data }) {
  const [hover, setHover] = useState(null);
  // Fill in the last 12 months so gaps show as zero rather than disappearing.
  const months = [];
  const now = new Date();
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    months.push({ key, label: d.toLocaleDateString('en-CA', { month: 'short' }), count: data.find((m) => m.month === key)?.count || 0 });
  }
  const max = Math.max(1, ...months.map((m) => m.count));
  return (
    <div>
      <div className="relative flex h-44 items-end gap-2 border-b border-white/10">
        {[0.5, 1].map((g) => (
          <div key={g} className="pointer-events-none absolute inset-x-0 border-t border-dashed border-white/5" style={{ bottom: `${g * 100}%` }}>
            <span className="absolute -top-2 right-0 bg-ink-850 pl-1 font-mono text-[10px] text-fog-400">{Math.round(max * g)}</span>
          </div>
        ))}
        {months.map((m, i) => (
          <div
            key={m.key}
            className="group relative flex h-full flex-1 cursor-default items-end justify-center"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          >
            <div
              className={`w-full max-w-7 rounded-t-[4px] transition-all duration-500 ${hover === i ? 'bg-sentry-300' : 'bg-sentry-500'}`}
              style={{ height: `${(m.count / max) * 100}%`, minHeight: m.count ? 3 : 0 }}
            />
            {hover === i && (
              <div className="absolute -top-9 z-10 rounded-lg border border-white/10 bg-ink-700 px-2 py-1 text-xs whitespace-nowrap shadow-lg">
                <span className="text-fog-400">{m.label}: </span>
                <span className="font-mono font-medium">{m.count} record{m.count === 1 ? '' : 's'}</span>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        {months.map((m) => (
          <div key={m.key} className="flex-1 text-center font-mono text-[10px] text-fog-400">{m.label}</div>
        ))}
      </div>
    </div>
  );
}

function Welcome() {
  const steps = [
    { to: '/app/settings', icon: CheckCircle2, t: 'Add your operator licence number', d: 'It is printed on every report.' },
    { to: '/app/products', icon: FlaskConical, t: 'Load your product catalogue', d: 'Names, PCP numbers and active ingredients.' },
    { to: '/app/team', icon: Users, t: 'Invite your technicians', d: 'Each gets their own login and licence number.' },
    { to: '/app/settings#billing', icon: ReceiptText, t: 'Set up how you get paid', d: 'Tax number, payment details and prices for invoices.' },
    { to: '/app/records/new', icon: Plus, t: 'Document your first job', d: 'Then hit "Complete" to lock it.' },
  ];
  return (
    <div className="card mb-6 overflow-hidden">
      <div className="flex items-center gap-3 border-b border-white/5 bg-gradient-to-r from-sentry-400/10 to-transparent px-6 py-4">
        <PartyPopper className="h-5 w-5 text-lime-glow" />
        <div>
          <div className="font-display font-semibold">Your workspace is ready</div>
          <div className="text-xs text-fog-400">Five steps to inspection-ready records and invoices that get paid.</div>
        </div>
      </div>
      <div className="grid gap-px bg-white/5 sm:grid-cols-2 lg:grid-cols-5">
        {steps.map((s, i) => (
          <Link key={s.t} to={s.to} className="group bg-ink-850 p-5 transition hover:bg-ink-800">
            <div className="mono-label mb-2">Step {i + 1}</div>
            <s.icon className="mb-2 h-5 w-5 text-sentry-400" />
            <div className="text-sm font-medium group-hover:text-sentry-300">{s.t}</div>
            <div className="mt-1 text-xs text-fog-400">{s.d}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}

/** One line on what is owed, for owners and administrators. */
function MoneyStrip() {
  const { data } = useInvoicesQuery({ limit: 1 });
  if (!data?.total) return null;
  const { outstanding, overdue, overdueCount, drafts } = data.summary;
  const items = [
    ['/app/invoices?status=open', money(outstanding), 'owing to you'],
    ['/app/invoices?status=overdue', money(overdue), overdueCount ? `past due on ${overdueCount} invoice${overdueCount === 1 ? '' : 's'}` : 'past due', overdue > 0],
    ['/app/invoices?status=draft', drafts, `invoice draft${drafts === 1 ? '' : 's'} to send`],
  ];
  return (
    <section aria-label="Invoices" className="card mt-4 grid divide-y divide-white/5 overflow-hidden sm:grid-cols-3 sm:divide-x sm:divide-y-0">
      {items.map(([to, value, label, alert]) => (
        <Link key={to} to={to} className="flex items-baseline gap-2 px-5 py-4 hover:bg-white/[0.03]">
          <span className={`font-display text-xl font-semibold ${alert ? 'text-pest-400' : ''}`}>{value}</span><span className="text-sm text-fog-400">{label}</span>
        </Link>
      ))}
    </section>
  );
}

export default function Dashboard() {
  const isAdmin = useSelector(selectIsAdmin);
  const { user } = useSelector((s) => s.auth);
  const { data, isLoading } = useStatsQuery();
  const { data: me } = useMeQuery();
  const [params] = useSearchParams();
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  if (isLoading || !data) return <BugSpinner label="Loading dashboard" />;
  const { totals, pests, monthly, followUps } = data;
  const maxPest = Math.max(1, ...pests.map((p) => p.count));

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow={new Date().toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' })}
        title={`${greet}, ${user?.name?.split(' ')[0]}`}
        actions={<Link to="/app/records/new" className="btn-primary"><Plus className="h-4 w-4" /> New record</Link>}
      />
      {(params.get('welcome') || totals.all === 0) && <Welcome />}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Tile icon={ScrollText} label="Records this month" value={totals.thisMonth} sub={`${totals.all} all time`} />
        <Tile icon={CheckCircle2} label="Completed & locked" value={totals.completed} />
        <Tile icon={FilePen} label="Open drafts" value={totals.drafts} tone="text-amber-glow" sub={totals.drafts ? 'Complete them to lock the record' : 'All caught up'} />
        <Tile icon={Sparkles} label="AI summaries" value={me?.ai ? `${me.ai.orgUsed}/${me.ai.orgLimit}` : '—'} tone="text-lime-glow" sub="Company, this month" />
      </div>

      {isAdmin && <MoneyStrip />}

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <section className="card p-6">
          <div className="mb-6 flex items-baseline justify-between">
            <h2 className="font-display font-semibold">Service records per month</h2>
            <span className="mono-label">Last 12 months</span>
          </div>
          <MonthlyBars data={monthly} />
        </section>

        <section className="card p-6">
          <h2 className="mb-5 font-display font-semibold">Top target pests</h2>
          {pests.length === 0 ? (
            <p className="text-sm text-fog-400">No records yet.</p>
          ) : (
            <ul className="space-y-3.5">
              {pests.map((p) => (
                <li key={p.pest}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="capitalize">{p.pest}</span>
                    <span className="font-mono text-fog-300">{p.count}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/5">
                    <div className="h-full rounded-full bg-sentry-500" style={{ width: `${(p.count / maxPest) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card mt-4 p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 font-display font-semibold"><CalendarClock className="h-4 w-4 text-amber-glow" /> Follow-ups due within 7 days</h2>
          <Link to="/app/records" className="text-sm text-sentry-400 hover:underline">All records</Link>
        </div>
        {followUps.length === 0 ? (
          <p className="text-sm text-fog-400">Nothing due. Follow-ups you schedule on completed records show up here.</p>
        ) : (
          <div className="divide-y divide-white/5">
            {followUps.map((f) => {
              const overdue = new Date(f.followUp.date) < new Date();
              return (
                <Link key={f.id} to={`/app/records/${f.id}`} className="flex items-center justify-between gap-4 py-3 hover:text-sentry-300">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{f.customer?.name || f.site?.street || f.jobNumber}</div>
                    <div className="truncate text-xs text-fog-400">{f.jobNumber} · {(f.service?.targetPests || []).join(', ')}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className={`chip ${overdue ? 'bg-pest-500/10 text-pest-400' : 'bg-amber-glow/10 text-amber-glow'}`}>
                      {overdue ? 'Overdue · ' : ''}{fmtDate(f.followUp.date)}
                    </span>
                    <ArrowRight className="h-4 w-4 text-fog-400" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
