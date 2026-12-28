import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, BadgeCheck, Bot, Camera, Check, ClipboardCheck, FileLock2, Gauge, Lock, MapPin, MousePointerClick,
  PenLine, ShieldCheck, Sparkles, Timer, Users, Zap,
} from 'lucide-react';
import Logo from '../components/Logo';

const StoryScene = lazy(() => import('../three/StoryScene'));

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

const CHAPTERS = [
  {
    n: '01',
    kicker: 'On site',
    title: 'Document while you work, not after.',
    body: 'Pests, activity level, conducive conditions, GPS-tagged photos. A mobile form built for gloves and bad lighting, with a fresh job number on every visit.',
    icon: Camera,
    side: 'left',
  },
  {
    n: '02',
    kicker: 'Treatment',
    title: 'Every product, every placement, on the record.',
    body: 'Pick from your company catalogue: product name, PCP registration number and active ingredient fill in automatically. Log the amount, method and exactly where it was placed, as Ontario O. Reg. 63/09 expects.',
    icon: ClipboardCheck,
    side: 'right',
  },
  {
    n: '03',
    kicker: 'Lock-down',
    title: 'Checked against your province. Then locked.',
    body: 'Completion is blocked until every required field is there. The customer signs on screen, the record locks, and it is kept for the full retention period. Changes become signed amendments.',
    icon: FileLock2,
    side: 'left',
  },
  {
    n: '04',
    kicker: 'Delivered',
    title: 'A report your customer actually reads.',
    body: 'One tap writes a plain-English summary with findings, prevention tips and re-entry precautions, on top of the full compliance record. Print or save as PDF on the spot.',
    icon: Sparkles,
    side: 'right',
  },
];

function Hud({ hudRef }) {
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-20 hidden w-56 md:block" ref={hudRef} style={{ opacity: 0 }}>
      <div className="glass rounded-2xl p-4">
        <div className="mono-label mb-2 flex items-center justify-between">
          <span>Threat level</span>
          <span data-hud="pct" className="text-fog-100">100%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
          <div data-hud="bar" className="h-full rounded-full bg-gradient-to-r from-pest-500 to-amber-glow" style={{ width: '100%' }} />
        </div>
        <div className="mt-3 flex items-center gap-2 text-xs text-fog-300">
          <span data-hud="dot" className="h-2 w-2 rounded-full bg-pest-500 shadow-[0_0_10px] shadow-pest-500" />
          <span data-hud="state">Infestation detected</span>
        </div>
      </div>
    </div>
  );
}

const PHASE_LABELS = [
  [0.12, 'Infestation detected'],
  [0.3, 'Technician on site'],
  [0.74, 'Treatment in progress'],
  [0.86, 'Property secured'],
  [1.01, 'Report locked & delivered'],
];

export default function Landing() {
  const storyRef = useRef(null);
  const progress = useRef(0);
  const hudRef = useRef(null);
  const [squashed, setSquashed] = useState(0);
  const [webgl] = useState(hasWebGL);
  const onSquash = useCallback(() => setSquashed((n) => n + 1), []);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = storyRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const range = rect.height - window.innerHeight;
      const p = Math.min(1, Math.max(0, -rect.top / range));
      progress.current = p;
      const hud = hudRef.current;
      if (hud) {
        const threat = Math.round(100 * (1 - Math.min(1, Math.max(0, (p - 0.3) / 0.52))));
        hud.style.opacity = p > 0.02 && rect.bottom > window.innerHeight * 0.5 ? '1' : '0';
        hud.querySelector('[data-hud="pct"]').textContent = `${threat}%`;
        const bar = hud.querySelector('[data-hud="bar"]');
        bar.style.width = `${Math.max(threat, 2)}%`;
        const clean = threat < 15;
        bar.className = `h-full rounded-full bg-gradient-to-r ${clean ? 'from-sentry-500 to-lime-glow' : 'from-pest-500 to-amber-glow'}`;
        hud.querySelector('[data-hud="dot"]').className = `h-2 w-2 rounded-full shadow-[0_0_10px] ${clean ? 'bg-sentry-400 shadow-sentry-400' : 'bg-pest-500 shadow-pest-500'}`;
        hud.querySelector('[data-hud="state"]').textContent = PHASE_LABELS.find(([lim]) => p < lim)[1];
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div className="bg-ink-900">
      {/* ---- nav ---- */}
      <header className="fixed inset-x-0 top-0 z-30">
        <div className="mx-auto mt-3 flex max-w-6xl items-center justify-between rounded-2xl px-4 py-2.5 glass">
          <Link to="/" aria-label="PestSentry home"><Logo /></Link>
          <nav className="hidden items-center gap-7 text-sm text-fog-300 md:flex">
            <a href="#product" className="hover:text-fog-100">Product</a>
            <a href="#compliance" className="hover:text-fog-100">Compliance</a>
            <a href="#ai" className="hover:text-fog-100">AI guardrails</a>
            <a href="#pricing" className="hover:text-fog-100">Pricing</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/login" className="btn px-3 text-fog-200 hover:text-white">Sign in</Link>
            <Link to="/register" className="btn-primary">Start free trial</Link>
          </div>
        </div>
      </header>

      {/* ---- scroll story ---- */}
      <section ref={storyRef} className="relative" style={{ height: '560vh' }} aria-label="How PestSentry works">
        <div className="sticky top-0 h-screen w-full overflow-hidden">
          {webgl ? (
            <Suspense fallback={<div className="grid-bg h-full w-full" />}>
              <StoryScene progressRef={progress} onSquash={onSquash} />
            </Suspense>
          ) : (
            <div className="grid-bg h-full w-full bg-[radial-gradient(circle_at_50%_40%,#12573f_0%,transparent_60%)]" />
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-ink-900 to-transparent" />
          <div className="pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-ink-900/75 via-ink-900/25 to-transparent" />
        </div>

        <div className="pointer-events-none absolute inset-0">
          {/* hero */}
          <div className="flex h-screen items-center">
            <div className="mx-auto w-full max-w-6xl px-6 pt-16">
              <div className="max-w-2xl animate-fade-up">
                <div className="chip pointer-events-auto mb-5 bg-pest-500/10 text-pest-400 ring-1 ring-pest-500/30">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-pest-500" /> Built for Canadian pest management companies
                </div>
                <h1 className="font-display text-5xl leading-[1.02] font-bold tracking-tight sm:text-6xl lg:text-7xl">
                  Kill the bugs.<br />
                  <span className="text-gradient">Not your evenings.</span>
                </h1>
                <p className="mt-6 max-w-xl text-lg text-fog-300">
                  PestSentry turns every job into a compliant, customer-ready service report before you're back in the truck:
                  PCP numbers, placements, signatures and a plain-English summary in one place.
                </p>
                <div className="pointer-events-auto mt-8 flex flex-wrap items-center gap-3">
                  <Link to="/register" className="btn-primary px-5 py-3 text-base">
                    Start 14-day free trial <ArrowRight className="h-4 w-4" />
                  </Link>
                  <a href="#product" className="btn-ghost px-5 py-3 text-base">See how it works</a>
                </div>
                <div className="mt-8 flex items-center gap-3 text-sm text-fog-400">
                  <MousePointerClick className="h-4 w-4 text-sentry-400" />
                  <span>Click a bug to squash it, then scroll to send in the technician.</span>
                  {squashed > 0 && (
                    <span className="chip bg-lime-glow/10 font-mono text-lime-glow ring-1 ring-lime-glow/30">
                      {squashed} squashed
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* chapters */}
          <div id="product" className="scroll-mt-24" />
          {CHAPTERS.map((c) => (
            <div key={c.n} className="flex h-[115vh] items-center">
              <div className={`mx-auto flex w-full max-w-6xl px-6 ${c.side === 'right' ? 'justify-end' : ''}`}>
                <article className="glass pointer-events-auto max-w-md rounded-3xl p-7">
                  <div className="mb-4 flex items-center gap-3">
                    <span className="font-mono text-3xl font-medium text-sentry-400/80">{c.n}</span>
                    <span className="h-px flex-1 bg-gradient-to-r from-sentry-400/40 to-transparent" />
                    <c.icon className="h-5 w-5 text-sentry-400" />
                  </div>
                  <div className="mono-label mb-2">{c.kicker}</div>
                  <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">{c.title}</h2>
                  <p className="mt-3 text-fog-300">{c.body}</p>
                </article>
              </div>
            </div>
          ))}
        </div>
      </section>
      <Hud hudRef={hudRef} />

      {/* ---- stats strip ---- */}
      <section className="relative border-y border-white/5 bg-ink-850/60">
        <div className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-6 py-10 md:grid-cols-4">
          {[
            ['< 2 min', 'to a finished report', Timer],
            ['0', 'missing PCP numbers at inspection', BadgeCheck],
            ['2 yrs+', 'locked retention, by province', Lock],
            ['1 tap', 'customer summary, with limits', Zap],
          ].map(([v, l, Icon]) => (
            <div key={l} className="flex items-start gap-3">
              <Icon className="mt-1 h-5 w-5 text-sentry-400" />
              <div>
                <div className="font-display text-3xl font-semibold">{v}</div>
                <div className="text-sm text-fog-400">{l}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ---- features ---- */}
      <section className="mx-auto max-w-6xl px-6 py-24">
        <div className="max-w-2xl">
          <div className="mono-label mb-3">Everything after the treatment</div>
          <h2 className="font-display text-4xl font-semibold tracking-tight">The paperwork side of pest control, handled.</h2>
        </div>
        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {[
            [ClipboardCheck, 'Product catalogue', 'Load your products once. Technicians pick from a list, so names, PCP numbers and active ingredients are never mistyped.'],
            [MapPin, 'Placement log', 'Each product line records its method, amount, concentration and where it was placed: kitchen cabinets, crawlspace, bait station #4.'],
            [PenLine, 'On-screen signatures', 'The customer acknowledges the service and precautions on your phone. Signature and timestamp are stored with the record.'],
            [FileLock2, 'Locked records', 'Completed records cannot be deleted. Edits need a reason and are kept as amendments with who and when.'],
            [Users, 'Team & seats', 'Owners add technicians in seconds, set their licence numbers and switch off access the moment someone leaves.'],
            [Gauge, 'Operations dashboard', 'Jobs this month, top pests, drafts left open and follow-ups due this week, at a glance.'],
          ].map(([Icon, t, d]) => (
            <div key={t} className="card group p-6 transition hover:border-sentry-400/30">
              <div className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-sentry-400/10 text-sentry-400 ring-1 ring-sentry-400/20 transition group-hover:scale-105">
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="font-display text-lg font-semibold">{t}</h3>
              <p className="mt-2 text-sm text-fog-400">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---- compliance ---- */}
      <section id="compliance" className="scroll-mt-24 border-y border-white/5 bg-ink-850/50">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-24 lg:grid-cols-2">
          <div>
            <div className="mono-label mb-3">Canada first · Ontario ready</div>
            <h2 className="font-display text-4xl font-semibold tracking-tight">Built around what an inspector asks for.</h2>
            <p className="mt-4 text-fog-300">
              Each province's documentation rules are encoded as a checklist. A record cannot be completed until the
              required fields are there, and it is kept for that province's retention period.
            </p>
            <ul className="mt-8 space-y-3">
              {[
                'Street address of the treated property and unique job number',
                'Product name and Pest Control Products Act registration (PCP) number',
                'Amount, method and each location where pesticide was placed',
                'Technician and operator licence numbers, stored with the record when it is completed',
                'Precautions and re-entry instructions given to the customer',
                'Ontario: kept at least 2 years after the job (O. Reg. 63/09)',
              ].map((t) => (
                <li key={t} className="flex gap-3 text-sm text-fog-200">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-sentry-400" />
                  {t}
                </li>
              ))}
            </ul>
            <p className="mt-6 text-xs text-fog-400">
              Ontario rules are encoded from the regulation; other provinces start from a conservative Canadian baseline.
              Always confirm requirements with your provincial regulator.
            </p>
          </div>
          <div className="card scan-line p-6 font-mono text-sm">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-fog-300">PS-2026-000142 · Province check</span>
              <span className="chip bg-sentry-400/10 text-sentry-300 ring-1 ring-sentry-400/25">ON · O. Reg. 63/09</span>
            </div>
            {[
              ['Site address', true], ['Target pest', true], ['PCP registration no.', true], ['Placement locations', true],
              ['Technician licence', true], ['Operator licence', true], ['Customer precautions', true], ['Customer signature', true],
            ].map(([k, ok], i) => (
              <div key={k} className="flex items-center justify-between border-b border-white/5 py-2.5" style={{ animation: `fade-up .4s ${i * 0.06}s both` }}>
                <span className="text-fog-300">{k}</span>
                <span className={ok ? 'text-sentry-400' : 'text-pest-400'}>{ok ? '✓ recorded' : '✗ missing'}</span>
              </div>
            ))}
            <div className="mt-5 flex items-center gap-2 text-sentry-300">
              <Lock className="h-4 w-4" /> Locked · retained until Dec 2028
            </div>
          </div>
        </div>
      </section>

      {/* ---- AI guardrails ---- */}
      <section id="ai" className="mx-auto max-w-6xl scroll-mt-24 px-6 py-24">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <div className="mono-label mb-3">AI with a leash</div>
            <h2 className="font-display text-4xl font-semibold tracking-tight">Writes the summary. Can't be used for anything else.</h2>
            <p className="mt-4 text-fog-300">
              Your technicians get a report writer, not a free chatbot on your account. Every summary is metered,
              cached and auditable, so you only pay once per job.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              [Bot, 'No prompt box', 'The AI only reads structured service facts. There is nowhere to type "write my essay".'],
              [ShieldCheck, 'Injection screening', 'Instruction-like text hidden in notes is blocked before it reaches the model, and logged.'],
              [Zap, 'Pay once per job', 'An unchanged record returns the saved summary instantly. Re-rolls are capped per record.'],
              [Gauge, 'Hard quotas', 'Monthly company limit plus a daily limit per technician, enforced across every server.'],
              [Lock, 'No customer PII sent', 'Names, phone numbers, emails and street addresses never leave PestSentry.'],
              [Users, 'Owner visibility', 'See usage per person, re-rolls per record and every flagged attempt.'],
            ].map(([Icon, t, d]) => (
              <div key={t} className="card p-5">
                <Icon className="mb-3 h-5 w-5 text-lime-glow" />
                <h3 className="font-semibold">{t}</h3>
                <p className="mt-1 text-sm text-fog-400">{d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---- pricing ---- */}
      <section id="pricing" className="scroll-mt-24 border-t border-white/5 bg-ink-850/50">
        <div className="mx-auto max-w-6xl px-6 py-24">
          <div className="text-center">
            <div className="mono-label mb-3">Pricing in CAD</div>
            <h2 className="font-display text-4xl font-semibold tracking-tight">Cheaper than one missed record.</h2>
            <p className="mt-3 text-fog-400">14-day free trial. No card required. Records stay yours forever.</p>
          </div>
          <div className="mt-12 grid gap-4 md:grid-cols-3">
            {[
              { name: 'Solo', price: 39, seats: '1 technician', ai: '150 AI summaries / mo', blurb: 'Owner-operators.' },
              { name: 'Team', price: 129, seats: 'Up to 10 people', ai: '1,000 AI summaries / mo', blurb: 'Growing crews.', hot: true },
              { name: 'Business', price: 349, seats: 'Up to 40 people', ai: '4,000 AI summaries / mo', blurb: 'Multi-branch operators.' },
            ].map((p) => (
              <div key={p.name} className={`card relative p-7 ${p.hot ? 'border-sentry-400/40 shadow-[0_0_60px_-20px] shadow-sentry-400/40' : ''}`}>
                {p.hot && <span className="chip absolute -top-3 left-7 bg-sentry-400 text-ink-950">Most popular</span>}
                <h3 className="font-display text-xl font-semibold">{p.name}</h3>
                <p className="text-sm text-fog-400">{p.blurb}</p>
                <div className="mt-5 flex items-baseline gap-1">
                  <span className="font-display text-5xl font-bold">${p.price}</span>
                  <span className="text-fog-400">/mo</span>
                </div>
                <ul className="mt-6 space-y-2.5 text-sm">
                  {[p.seats, p.ai, 'Unlimited service records', 'Province compliance checks', 'Printable / PDF reports', 'Audit trail & amendments'].map((f) => (
                    <li key={f} className="flex gap-2.5 text-fog-200"><Check className="h-4 w-4 text-sentry-400" />{f}</li>
                  ))}
                </ul>
                <Link to="/register" className={`${p.hot ? 'btn-primary' : 'btn-ghost'} mt-7 w-full`}>Start free trial</Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---- CTA ---- */}
      <section className="relative overflow-hidden">
        <div className="grid-bg absolute inset-0 opacity-60" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(34,214,143,0.18),transparent_60%)]" />
        <div className="relative mx-auto max-w-3xl px-6 py-28 text-center">
          <h2 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">Your next job could be documented in two minutes.</h2>
          <Link to="/register" className="btn-primary mt-8 px-6 py-3 text-base">Create your company account <ArrowRight className="h-4 w-4" /></Link>
        </div>
      </section>

      <footer className="border-t border-white/5">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-8 text-sm text-fog-400 sm:flex-row">
          <Logo />
          <span>© {new Date().getFullYear()} PestSentry · Made in Canada</span>
        </div>
      </footer>
    </div>
  );
}
