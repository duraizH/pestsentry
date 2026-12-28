import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { ChartNoAxesColumn, Contact, FlaskConical, LayoutDashboard, LogOut, Megaphone, Menu, MessagesSquare, Plus, ReceiptText, ScrollText, Settings, Users, X } from 'lucide-react';
import Logo from './Logo';
import { BugSpinner, Meter } from './ui';
import ChangePasswordModal from './ChangePasswordModal';
import { api, useLogoutMutation, useMeQuery } from '../lib/api';
import { selectIsAdmin, sessionCleared } from '../lib/authSlice';

const NAV = [
  { items: [{ to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true }] },
  {
    title: 'Field work',
    items: [
      { to: '/app/records', label: 'Service records', icon: ScrollText },
      { to: '/app/products', label: 'Products', icon: FlaskConical },
    ],
  },
  {
    title: 'Customers',
    admin: true,
    items: [
      { to: '/app/customers', label: 'Customers', icon: Contact },
      { to: '/app/messages', label: 'Messages', icon: MessagesSquare },
      { to: '/app/marketing', label: 'Marketing & reminders', icon: Megaphone },
    ],
  },
  {
    title: 'Money',
    admin: true,
    items: [
      { to: '/app/invoices', label: 'Invoices', icon: ReceiptText },
      { to: '/app/finance', label: 'Finance', icon: ChartNoAxesColumn },
    ],
  },
  {
    title: 'Company',
    items: [
      { to: '/app/team', label: 'Team & AI usage', icon: Users, admin: true },
      { to: '/app/settings', label: 'Settings', icon: Settings },
    ],
  },
];

function TrialBanner({ org }) {
  if (org?.planStatus !== 'trialing' || !org.trialEndsAt) return null;
  const days = Math.max(0, Math.ceil((new Date(org.trialEndsAt) - Date.now()) / 86400000));
  return (
    <div className="mx-3 mb-3 rounded-xl border border-amber-glow/20 bg-amber-glow/5 p-3 text-xs text-amber-glow">
      {days > 0 ? `Trial: ${days} day${days === 1 ? '' : 's'} left` : 'Trial ended: records still work, AI summaries paused'}
    </div>
  );
}

/** Phone menu. A native modal dialog, so focus, Esc and the page behind are handled by the browser. */
function Drawer({ onClose, children }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el.open) el.showModal();
    const wide = window.matchMedia('(min-width: 64rem)');
    wide.addEventListener('change', onClose);
    return () => { wide.removeEventListener('change', onClose); el.close(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <dialog ref={ref} aria-label="Menu" className="drawer w-64 animate-fade-up text-fog-100"
      onCancel={(e) => { e.preventDefault(); onClose(); }} onClose={() => { if (ref.current && !ref.current.open) onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {children}
    </dialog>
  );
}

const SITE_TITLE = document.title;
const TITLES = NAV.flatMap((g) => g.items);

/** Name the browser tab after the section, and move focus to the new page for keyboard and screen reader users. */
function usePageChange(main) {
  const { pathname } = useLocation();
  const last = useRef(pathname);
  useEffect(() => {
    const section = TITLES.filter((n) => pathname === n.to || pathname.startsWith(`${n.to}/`)).sort((a, b) => b.to.length - a.to.length)[0];
    document.title = `${section?.label || 'Dashboard'} | PestSentry`;
    if (last.current !== pathname) main.current?.focus({ preventScroll: true });
    last.current = pathname;
  }, [pathname, main]);
  useEffect(() => () => { document.title = SITE_TITLE; }, []);
}

export default function AppShell() {
  const main = useRef(null);
  usePageChange(main);
  const { user, org } = useSelector((s) => s.auth);
  const isAdmin = useSelector(selectIsAdmin);
  const { data: me } = useMeQuery(undefined, { pollingInterval: 5 * 60_000 });
  const [logout] = useLogoutMutation();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const signOut = async () => {
    await logout().catch(() => {});
    dispatch(sessionCleared());
    dispatch(api.util.resetApiState());
    navigate('/login');
  };

  const sidebar = (
    <div className="flex h-full w-64 flex-col border-r border-white/5 bg-ink-850">
      <div className="flex items-center justify-between px-5 py-5">
        <Logo />
        <button className="text-fog-400 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
      </div>
      <div className="px-3">
        <NavLink to="/app/records/new" onClick={() => setOpen(false)} className="btn-primary mb-5 w-full">
          <Plus className="h-4 w-4" /> New service record
        </NavLink>
      </div>
      <nav aria-label="Main" className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-4">
        {NAV.filter((g) => !g.admin || isAdmin).map((g) => (
          <div key={g.title || 'top'}>
            {g.title && <h2 className="mb-1 px-3 text-xs font-medium text-fog-400">{g.title}</h2>}
            <ul className="space-y-0.5">
              {g.items.filter((n) => !n.admin || isAdmin).map((n) => (
                <li key={n.to}>
                  <NavLink
                    to={n.to}
                    end={n.end}
                    onClick={() => setOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${
                        isActive ? 'bg-sentry-400/10 text-sentry-300 ring-1 ring-sentry-400/20' : 'text-fog-300 hover:bg-white/[0.04] hover:text-fog-100'
                      }`
                    }
                  >
                    <n.icon className="h-4 w-4" /> {n.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      {me?.ai && (
        <div className="mx-3 mb-3 space-y-3 rounded-xl border border-white/5 bg-ink-950/40 p-3">
          <div className="mono-label">AI summaries</div>
          <Meter label="Company this month" used={me.ai.orgUsed} limit={me.ai.orgLimit} />
          <Meter label="You today" used={me.ai.userUsedToday} limit={me.ai.userDailyLimit} />
        </div>
      )}
      <TrialBanner org={org} />
      <div className="flex items-center gap-3 border-t border-white/5 p-4">
        <div className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-sentry-400 to-sentry-600 font-display text-sm font-bold text-ink-950">
          {user?.name?.[0]?.toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{user?.name}</div>
          <div className="truncate text-xs text-fog-400 capitalize">{user?.role} · {org?.name}</div>
        </div>
        <button onClick={signOut} className="rounded-lg p-2 text-fog-400 hover:bg-white/5 hover:text-fog-100" title="Sign out" aria-label="Sign out">
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen lg:pl-64 print:pl-0">
      <div className="fixed inset-y-0 left-0 z-30 hidden lg:block print:hidden">{sidebar}</div>
      {open && <Drawer onClose={() => setOpen(false)}>{sidebar}</Drawer>}
      <header className="no-print sticky top-0 z-20 flex items-center justify-between border-b border-white/5 bg-ink-900/80 px-4 py-3 backdrop-blur lg:hidden">
        <button onClick={() => setOpen(true)} className="rounded-lg p-2 text-fog-300" aria-label="Open menu" aria-haspopup="dialog" aria-expanded={open}><Menu className="h-5 w-5" /></button>
        <Logo compact />
        <NavLink to="/app/records/new" className="rounded-lg bg-sentry-500 p-2 text-ink-950" aria-label="New record"><Plus className="h-5 w-5" /></NavLink>
      </header>
      <main ref={main} tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 outline-none sm:px-8 sm:py-10 print:max-w-none print:p-0">
        <Suspense fallback={<BugSpinner />}>
          <Outlet />
        </Suspense>
      </main>
      {user?.mustChangePassword && <ChangePasswordModal forced />}
    </div>
  );
}
