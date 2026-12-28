import { useDeferredValue, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, MailWarning, Search } from 'lucide-react';
import { useCustomerLookupQuery } from '../lib/api';
import { fmtAddress } from '../lib/format';
import { toCents, toDollars } from '../lib/money';

export function Badge({ map, value }) {
  const s = map[value];
  return s ? <span className={`chip whitespace-nowrap ${s.tone}`}>{s.label}</span> : null;
}

export function SearchBox({ value, onChange, placeholder, label = 'Search' }) {
  const [q, setQ] = useState(value);
  const sent = useRef(value); // what this box last put in the URL
  useEffect(() => { // the URL changed some other way (Back, a menu link): follow it
    if (value === sent.current) return;
    sent.current = value;
    setQ(value);
  }, [value]);
  useEffect(() => {
    if (q === sent.current) return undefined;
    const t = setTimeout(() => { sent.current = q; onChange(q); }, 300);
    return () => clearTimeout(t);
  }, [q, onChange]);
  return (
    <div className="relative sm:w-80">
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-fog-400" />
      <input type="search" className="input pl-9" aria-label={label} placeholder={placeholder} value={q} onChange={(e) => setQ(e.target.value)} />
    </div>
  );
}

/** Links styled as tabs: each one is a real URL. */
export function TabNav({ tabs, value, onChange, label }) {
  const ref = useRef(null);
  useEffect(() => { // on a phone the selected tab can be out of sight
    const nav = ref.current;
    const tab = nav.querySelector('[aria-current]');
    if (tab) nav.scrollLeft = tab.offsetLeft - nav.offsetLeft - (nav.clientWidth - tab.clientWidth) / 2;
  }, [value]);
  return (
    <nav ref={ref} aria-label={label} className="flex gap-5 overflow-x-auto border-b border-white/[0.07]">
      {tabs.map(([v, l, n]) => (
        <button key={v} type="button" className="tab" aria-current={value === v ? 'page' : undefined} onClick={() => onChange(v)}>
          {l}{n > 0 && <span className="ml-1.5 text-xs text-fog-400">{n}</span>}
        </button>
      ))}
    </nav>
  );
}

export function Pager({ data, page, onPage, noun }) {
  if (!data || data.pages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-fog-400">
      <span>{data.total} {noun}</span>
      <div className="flex items-center gap-2">
        <button className="btn-ghost px-2.5 py-1.5" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></button>
        <span>Page {page} of {data.pages}</span>
        <button className="btn-ghost px-2.5 py-1.5" disabled={page >= data.pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

/** Dollar input that reports cents. Keeps what was typed until focus leaves. */
export function MoneyInput({ cents, onChange, className = '', ...props }) {
  const [text, setText] = useState(null);
  const ref = useRef(null);
  const invalid = text !== null && Number.isNaN(toCents(text));
  useEffect(() => { ref.current.setCustomValidity(invalid ? 'Enter an amount like 1250.50' : ''); }, [invalid]); // stops the form being submitted
  return (
    <>
    <div className="relative">
      <span aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm text-fog-400">$</span>
      <input
        ref={ref} inputMode="decimal" placeholder="0.00" className={`input pl-7 tabular-nums ${className}`} aria-invalid={invalid || undefined}
        value={text ?? toDollars(cents)}
        onFocus={(e) => { if (!invalid) setText(toDollars(cents)); e.target.select(); }}
        onChange={(e) => {
          setText(e.target.value);
          const c = toCents(e.target.value);
          onChange(Number.isNaN(c) ? 0 : c);
        }}
        onBlur={() => { if (!invalid) setText(null); }}
        {...props}
      />
    </div>
    {invalid && <span role="alert" className="mt-1 block text-xs text-pest-400">Enter an amount like 1250.50</span>}
    </>
  );
}

export function AddressFields({ value, onChange, provinces, prefix = '' }) {
  const set = (k) => (e) => onChange({ ...value, [k]: e.target.value });
  const auto = (t) => (prefix ? `${prefix} ${t}` : t);
  const f = (label, k, token, cls, extra) => (
    <label className={`block ${cls}`}>
      <span className="field-label">{label}</span>
      <input className="input" value={value[k] || ''} onChange={set(k)} autoComplete={auto(token)} {...extra} />
    </label>
  );
  return (
    <div className="grid grid-cols-6 gap-3">
      {f('Street', 'street', 'address-line1', 'col-span-6 sm:col-span-4')}
      {f('Unit', 'unit', 'address-line2', 'col-span-6 sm:col-span-2')}
      {f('City', 'city', 'address-level2', 'col-span-6 sm:col-span-3')}
      <label className="col-span-3 block sm:col-span-1">
        <span className="field-label">Province</span>
        <select className="input px-2" value={value.province || ''} onChange={set('province')} autoComplete={auto('address-level1')}>
          <option value="">Choose</option>
          {provinces.map((p) => <option key={p}>{p}</option>)}
        </select>
      </label>
      {f('Postal code', 'postal', 'postal-code', 'col-span-3 sm:col-span-2', { style: { textTransform: 'uppercase' }, maxLength: 12 })}
    </div>
  );
}

/** Search-as-you-type customer field. Follows the ARIA combobox pattern. */
export function CustomerPicker({ onPick, label = 'Customer', placeholder = 'Search by name, phone, email or street', autoFocus }) {
  const id = useId();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const term = useDeferredValue(q.trim());
  const { data, isFetching } = useCustomerLookupQuery(term, { skip: term.length < 2 });
  const items = term.length >= 2 ? data?.items || [] : [];
  const show = open && term.length >= 2;

  const pick = (c) => {
    setQ('');
    setOpen(false);
    onPick(c);
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape' && show) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
    if (e.key === 'Enter') { e.preventDefault(); if (show && items[active]) pick(items[active]); }
    if (e.key === 'ArrowDown' && !show) { e.preventDefault(); setOpen(true); return; }
    if (!show || !items.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((active + 1) % items.length); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((active - 1 + items.length) % items.length); }
  };
  return (
    <div className="relative">
      <label htmlFor={id} className="field-label">{label}</label>
      <input
        id={id} className="input" role="combobox" aria-expanded={show} aria-controls={`${id}-list`} aria-autocomplete="list" autoComplete="off" data-autofocus={autoFocus || undefined}
        aria-activedescendant={show && items[active] ? `${id}-${active}` : undefined}
        placeholder={placeholder} value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={onKeyDown}
      />
      {show && (
        <ul id={`${id}-list`} role="listbox" aria-label="Customers" className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-white/10 bg-ink-700 p-1 shadow-2xl">
          {items.map((c, i) => (
            <li key={c.id} id={`${id}-${i}`} role="option" aria-selected={i === active} onMouseDown={(e) => { e.preventDefault(); pick(c); }} onMouseEnter={() => setActive(i)}
              className={`cursor-pointer rounded-lg px-3 py-2 text-sm ${i === active ? 'bg-white/10' : ''}`}>
              <div className="font-medium">{c.name}</div>
              <div className="truncate text-xs text-fog-400">{[c.phone, c.email, fmtAddress(c.sites?.[0] || c.billing)].filter(Boolean).join(', ')}</div>
            </li>
          ))}
          {!items.length && <li className="px-3 py-2 text-sm text-fog-400">{isFetching ? 'Searching…' : `No customer matches “${term}”`}</li>}
        </ul>
      )}
    </div>
  );
}

/** Shown wherever email is sent while no mail server is connected. */
export function PreviewModeNotice({ live }) {
  if (live !== false) return null;
  return (
    <div className="no-print mb-5 flex items-start gap-3 rounded-xl border border-amber-glow/25 bg-amber-glow/5 px-4 py-3 text-sm">
      <MailWarning aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-glow" />
      <p className="text-fog-300">
        <strong className="font-medium text-fog-100">Emails are not being delivered.</strong> No mail server is connected, so messages are saved here for you to read but never reach customers. To send for real, ask whoever runs your server to connect a mail provider (<code className="font-mono text-xs">SMTP_URL</code>).
      </p>
    </div>
  );
}

export function BackLink({ to, children }) {
  return <Link to={to} className="no-print mb-3 inline-flex items-center gap-1 text-sm text-fog-400 hover:text-fog-100"><ChevronLeft className="h-4 w-4" /> {children}</Link>;
}
