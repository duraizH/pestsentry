import { useId } from 'react';

export function LogoMark({ className = 'h-8 w-8' }) {
  // Unique per instance: a shared id breaks when the first copy sits in a display:none container.
  const gid = `ps-shield-${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4cecaa" />
          <stop offset="1" stopColor="#12b073" />
        </linearGradient>
      </defs>
      <path d="M24 3 6 9.5v12.8C6 33.6 13.6 41.8 24 45c10.4-3.2 18-11.4 18-22.7V9.5L24 3Z" fill={`url(#${gid})`} />
      <path d="M24 7.4 10 12.5v9.8c0 9 5.9 15.6 14 18.4 8.1-2.8 14-9.4 14-18.4v-9.8L24 7.4Z" fill="#07090c" />
      {/* bug */}
      <g fill="#e7ecef">
        <ellipse cx="24" cy="26.5" rx="4.6" ry="7" />
        <circle cx="24" cy="17.6" r="2.8" />
      </g>
      <g stroke="#e7ecef" strokeWidth="1.6" strokeLinecap="round" fill="none">
        <path d="M22.6 15.4 20.5 12.4M25.4 15.4l2.1-3" />
        <path d="M19.6 23.2l-4-2.2M19.4 27h-4.3M19.8 30.6l-3.6 2.6M28.4 23.2l4-2.2M28.6 27h4.3M28.2 30.6l3.6 2.6" />
      </g>
      {/* strike */}
      <path d="M14.5 35.5 33.5 16.5" stroke="#ff5436" strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  );
}

export default function Logo({ className = '', compact = false }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark />
      {!compact && (
        <span className="font-display text-lg font-bold tracking-tight">
          Pest<span className="text-sentry-400">Sentry</span>
        </span>
      )}
    </span>
  );
}
