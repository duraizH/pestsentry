import { Suspense, lazy, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { ArrowRight, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import Logo from '../components/Logo';
import { Field, Input, Select } from '../components/ui';
import { errorMessage, useLoginMutation, useRegisterMutation } from '../lib/api';
import { tokenRefreshed } from '../lib/authSlice';

const BugShowcase = lazy(() => import('../three/BugShowcase'));

const PROVINCES = [
  ['ON', 'Ontario'], ['BC', 'British Columbia'], ['AB', 'Alberta'], ['SK', 'Saskatchewan'], ['MB', 'Manitoba'], ['QC', 'Québec'],
  ['NB', 'New Brunswick'], ['NS', 'Nova Scotia'], ['PE', 'Prince Edward Island'], ['NL', 'Newfoundland and Labrador'],
  ['YT', 'Yukon'], ['NT', 'Northwest Territories'], ['NU', 'Nunavut'],
];

function Shell({ children }) {
  const [kills, setKills] = useState(0);
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden border-r border-white/5 lg:block">
        <Suspense fallback={<div className="grid-bg h-full" />}>
          <BugShowcase onKill={() => setKills((k) => k + 1)} />
        </Suspense>
        <div className="pointer-events-none absolute inset-x-0 top-0 p-8">
          <Link to="/" className="pointer-events-auto"><Logo /></Link>
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 p-8">
          <div className="glass max-w-md rounded-2xl p-5">
            <div className="mono-label mb-2">Specimen · Blattella germanica</div>
            <p className="text-sm text-fog-300">
              The German cockroach is the most-treated indoor pest in Canadian multi-unit housing. PestSentry records every
              placement so the follow-up visit starts with facts.
            </p>
            <div className="mt-3 font-mono text-xs text-sentry-300">
              {kills > 0 ? `Specimens neutralised: ${kills}` : 'Tip: click the specimen.'}
            </div>
          </div>
        </div>
      </div>
      <div className="flex flex-col px-6 py-10 sm:px-12">
        <Link to="/" className="mb-10 lg:hidden"><Logo /></Link>
        <div className="m-auto w-full max-w-md animate-fade-up">{children}</div>
      </div>
    </div>
  );
}

function PasswordInput(props) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input type={show ? 'text' : 'password'} className="pr-11" {...props} />
      <button type="button" onClick={() => setShow(!show)} className="absolute top-1/2 right-3 -translate-y-1/2 text-fog-400 hover:text-fog-100" aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export function Login() {
  const [login, { isLoading, error }] = useLoginMutation();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '', remember: true });

  const submit = async (e) => {
    e.preventDefault();
    try {
      const data = await login(form).unwrap();
      dispatch(tokenRefreshed(data));
      navigate(location.state?.from || '/app', { replace: true });
    } catch {
      /* shown below */
    }
  };

  return (
    <Shell>
      <div className="mono-label mb-2">Welcome back</div>
      <h1 className="font-display text-3xl font-semibold tracking-tight">Sign in to PestSentry</h1>
      <p className="mt-2 text-sm text-fog-400">
        New company? <Link to="/register" className="text-sentry-400 hover:underline">Start a free trial</Link>
      </p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        <Field label="Email">
          <Input type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label="Password">
          <PasswordInput autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-fog-300">
          <input type="checkbox" className="accent-emerald-400" checked={form.remember} onChange={(e) => setForm({ ...form, remember: e.target.checked })} />
          Keep me signed in on this device
        </label>
        {error && <p className="rounded-xl bg-pest-500/10 px-3 py-2 text-sm text-pest-400 ring-1 ring-pest-500/25">{errorMessage(error)}</p>}
        <button className="btn-primary w-full py-3" disabled={isLoading}>
          {isLoading ? 'Signing in…' : <>Sign in <ArrowRight className="h-4 w-4" /></>}
        </button>
      </form>
      <p className="mt-8 flex items-center gap-2 text-xs text-fog-400">
        <ShieldCheck className="h-4 w-4 text-sentry-400" /> Technicians: your company administrator creates your account.
      </p>
    </Shell>
  );
}

export function Register() {
  const [register, { isLoading, error }] = useRegisterMutation();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [form, setForm] = useState({ companyName: '', province: 'ON', operatorLicenceNumber: '', name: '', email: '', password: '' });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    try {
      const data = await register(form).unwrap();
      dispatch(tokenRefreshed(data));
      navigate('/app?welcome=1', { replace: true });
    } catch {
      /* shown below */
    }
  };

  return (
    <Shell>
      <div className="mono-label mb-2">14-day free trial · no card</div>
      <h1 className="font-display text-3xl font-semibold tracking-tight">Set up your company</h1>
      <p className="mt-2 text-sm text-fog-400">
        Already have an account? <Link to="/login" className="text-sentry-400 hover:underline">Sign in</Link>
      </p>
      <form onSubmit={submit} className="mt-8 space-y-4">
        <Field label="Company name" required>
          <Input required value={form.companyName} onChange={set('companyName')} placeholder="Northern Shield Pest Control" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Province" required>
            <Select value={form.province} onChange={set('province')}>
              {PROVINCES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
            </Select>
          </Field>
          <Field label="Operator licence no." hint="You can add it later">
            <Input value={form.operatorLicenceNumber} onChange={set('operatorLicenceNumber')} />
          </Field>
        </div>
        <Field label="Your name" required>
          <Input required autoComplete="name" value={form.name} onChange={set('name')} />
        </Field>
        <Field label="Work email" required>
          <Input type="email" required autoComplete="email" value={form.email} onChange={set('email')} />
        </Field>
        <Field label="Password" required hint="At least 10 characters">
          <PasswordInput required minLength={10} autoComplete="new-password" value={form.password} onChange={set('password')} />
        </Field>
        {error && <p className="rounded-xl bg-pest-500/10 px-3 py-2 text-sm text-pest-400 ring-1 ring-pest-500/25">{errorMessage(error)}</p>}
        <button className="btn-primary w-full py-3" disabled={isLoading}>
          {isLoading ? 'Creating your workspace…' : <>Create company account <ArrowRight className="h-4 w-4" /></>}
        </button>
      </form>
    </Shell>
  );
}
