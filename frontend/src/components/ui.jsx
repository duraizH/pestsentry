import { forwardRef, useEffect, useId, useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { ACTIVITY, STATUS } from '../lib/format';

export function Field({ label, hint, error, required, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      {label && (
        <span className="field-label">
          {label}
          {required && <span className="ml-1 text-sentry-400">*</span>}
        </span>
      )}
      {children}
      {error ? (
        <span className="mt-1 block text-xs text-pest-400">{error}</span>
      ) : (
        hint && <span className="mt-1 block text-xs text-fog-400">{hint}</span>
      )}
    </label>
  );
}

export const Input = forwardRef(function Input({ className = '', invalid, ...props }, ref) {
  return <input ref={ref} className={`input ${className}`} aria-invalid={invalid || undefined} {...props} />;
});

export function Textarea({ className = '', invalid, ...props }) {
  return <textarea className={`input min-h-24 resize-y ${className}`} aria-invalid={invalid || undefined} {...props} />;
}

export function Select({ className = '', children, invalid, ...props }) {
  return (
    <select className={`input appearance-none bg-[length:16px] bg-[right_12px_center] bg-no-repeat pr-9 ${className}`}
      style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238b97a3' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}
      aria-invalid={invalid || undefined} {...props}>
      {children}
    </select>
  );
}

export function Toggle({ checked, onChange, label, description }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <label htmlFor={id} className="cursor-pointer">
        <span className="block text-sm font-medium text-fog-100">{label}</span>
        {description && <span className="mt-0.5 block text-xs text-fog-400">{description}</span>}
      </label>
      <button id={id} type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? 'bg-sentry-500' : 'bg-ink-500'}`}>
        <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition ${checked ? 'translate-x-5' : ''}`} />
      </button>
    </div>
  );
}

export function StatusBadge({ status }) {
  const s = STATUS[status] || STATUS.draft;
  return <span className={`chip ${s.tone}`}>{s.label}</span>;
}

export function ActivityBadge({ level }) {
  const a = ACTIVITY[level];
  if (!a) return null;
  return <span className={`chip ${a.tone}`}>{a.label}</span>;
}

/** A tiny animated cockroach used as the loading indicator. */
export function BugSpinner({ label = 'Loading', className = '' }) {
  return (
    <div className={`flex flex-col items-center justify-center gap-3 py-10 text-fog-400 ${className}`} role="status">
      <div className="relative h-14 w-14">
        <div className="absolute inset-0 rounded-full border border-dashed border-sentry-400/30" />
        <div className="absolute inset-0 animate-spin [animation-duration:2.4s]">
          <svg viewBox="0 0 24 24" className="absolute -top-1.5 left-1/2 h-5 w-5 -translate-x-1/2 rotate-90" aria-hidden>
            <ellipse cx="12" cy="13" rx="4" ry="6" fill="#4cecaa" />
            <circle cx="12" cy="6" r="2.4" fill="#4cecaa" />
            <path d="M8 10 4 8M8 13H3.5M8 16l-4 2.5M16 10l4-2M16 13h4.5M16 16l4 2.5" stroke="#4cecaa" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </div>
      </div>
      <span className="mono-label">{label}…</span>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      {Icon && (
        <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-sentry-400/10 text-sentry-400 ring-1 ring-sentry-400/20">
          <Icon className="h-6 w-6" />
        </div>
      )}
      <h3 className="font-display text-lg font-semibold">{title}</h3>
      {children && <p className="mt-1.5 max-w-md text-sm text-fog-400">{children}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function PageHeader({ eyebrow, title, children, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <div className="mono-label mb-1.5">{eyebrow}</div>}
        <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        {children && <p className="mt-1.5 text-sm text-fog-400">{children}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Meter({ used, limit, label }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;
  const tone = pct >= 90 ? 'from-pest-500 to-amber-glow' : pct >= 70 ? 'from-amber-glow to-lime-glow' : 'from-sentry-500 to-lime-glow';
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-xs">
        <span className="text-fog-300">{label}</span>
        <span className="font-mono text-fog-100">
          {used}<span className="text-fog-400">/{limit}</span>
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
        <div className={`h-full rounded-full bg-gradient-to-r ${tone} transition-all duration-700`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/**
 * Native modal dialog: the browser provides the focus trap, inert page, Esc
 * and focus return. Clicking outside closes it only when nothing can be lost.
 */
export function Modal({ open, ...props }) {
  return open ? <OpenModal {...props} /> : null;
}

function OpenModal({ onClose, title, children, footer, wide = false, lightDismiss = false }) {
  const ref = useRef(null);
  const titleId = useId();
  // Layout effect: the dialog must open before anything inside takes focus, or focus cannot return on close.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el.open) el.showModal();
    el.querySelector('[data-autofocus]')?.focus();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      closedby={lightDismiss ? 'any' : 'closerequest'}
      aria-labelledby={titleId}
      onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); onClose(); } }}
      onClose={() => {
        // Browsers may force a modal shut after repeated Esc. Keep React's state and the page in step.
        if (!ref.current || ref.current.open) return;
        onClose();
        setTimeout(() => { if (ref.current && !ref.current.open) ref.current.showModal(); }, 50);
      }}
      onClick={(e) => { if (lightDismiss && e.target === ref.current) onClose(); }}
      className={`modal card w-[calc(100%-2rem)] ${wide ? 'max-w-2xl' : 'max-w-md'} bg-ink-850 p-0 text-fog-100`}
    >
      <div className="p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={titleId} className="font-display text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-fog-400 hover:bg-white/5 hover:text-fog-100" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
        {footer && <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </dialog>
  );
}

/** Announced to screen readers and scrolled into view, so a long form never fails silently. */
export function FormError({ children }) {
  const ref = useRef(null);
  const shown = !!children;
  useEffect(() => { if (shown) ref.current.scrollIntoView({ block: 'nearest' }); }, [shown]);
  return shown ? <div ref={ref} role="alert" className="mt-3 scroll-m-20 rounded-xl bg-pest-500/10 p-3 text-sm text-pest-400">{children}</div> : null;
}

/** Ask before doing something that is hard to undo. */
export function ConfirmModal({ open, onClose, onConfirm, title, children, confirmLabel, busy, error, danger = true }) {
  return (
    <Modal open={open} onClose={onClose} title={title} lightDismiss
      footer={(
        <>
          <button type="button" data-autofocus className="btn-ghost" onClick={onClose}>Cancel</button>
          <button type="button" className={danger ? 'btn-danger' : 'btn-primary'} disabled={busy} onClick={onConfirm}>{confirmLabel}</button>
        </>
      )}>
      <div className="text-sm text-fog-300">{children}</div>
      <FormError>{error}</FormError>
    </Modal>
  );
}
