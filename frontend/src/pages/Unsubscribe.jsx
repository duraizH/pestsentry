import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';

export default function Unsubscribe() {
  const { token } = useParams();
  const url = `/api/public/unsubscribe/${encodeURIComponent(token)}`;
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = 'Email preferences';
    fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(r))).then(setInfo).catch(() => setError(true));
  }, [url]);

  const confirm = async () => {
    setBusy(true);
    const ok = await fetch(url, { method: 'POST' }).then((r) => r.ok).catch(() => false);
    setBusy(false);
    if (ok) setInfo({ ...info, unsubscribed: true });
    else setError(true);
  };

  return (
    <main className="grid min-h-screen place-items-center bg-neutral-200 p-6 text-neutral-900" style={{ colorScheme: 'light' }}>
      <div className="w-full max-w-md rounded bg-white p-8 shadow-xl" aria-live="polite">
        {error ? (
          <>
            <h1 className="font-display text-xl font-semibold">That did not work</h1>
            <p className="mt-2 text-sm text-neutral-600">The link may be incomplete. Open it again from the email, or reply to the email and ask to be removed.</p>
          </>
        ) : !info ? <p role="status">Loading…</p> : info.unsubscribed ? (
          <>
            <h1 className="font-display text-xl font-semibold">You are unsubscribed</h1>
            <p className="mt-2 text-sm text-neutral-600">{info.company} will not send offers or service reminders to {info.email}. You will still get invoices and appointment notices for work you book.</p>
          </>
        ) : (
          <>
            <h1 className="font-display text-xl font-semibold">Stop marketing emails?</h1>
            <p className="mt-2 text-sm text-neutral-600">{info.company} will stop sending offers and service reminders to {info.email}. Invoices and appointment notices are not affected.</p>
            <button onClick={confirm} disabled={busy} className="btn mt-6 w-full bg-neutral-900 text-white hover:bg-black">Unsubscribe</button>
          </>
        )}
      </div>
    </main>
  );
}
