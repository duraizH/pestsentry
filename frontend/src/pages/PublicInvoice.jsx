import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { Download, Printer } from 'lucide-react';
import InvoicePaper from '../components/InvoicePaper';
import { fmtDate } from '../lib/format';
import { money } from '../lib/money';

// What a customer sees after clicking the link in their email. No account needed.
export default function PublicInvoice() {
  const { token } = useParams();
  const { status } = useSelector((s) => s.auth);
  const [inv, setInv] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetch(`/api/public/invoices/${encodeURIComponent(token)}`)
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error);
        setInv(data);
        document.title = `Invoice ${data.number} from ${data.from.name}`;
      })
      .catch((e) => { document.title = 'Invoice not found'; setError(e.message || 'This page could not be loaded. Check your connection and try again.'); });
  }, [token]);

  // Signed-in staff looking at their own invoice do not count as the customer opening it.
  useEffect(() => {
    if (inv && status === 'anonymous') fetch(`/api/public/invoices/${encodeURIComponent(token)}/viewed`, { method: 'POST' }).catch(() => {});
  }, [inv, status, token]);

  if (error) {
    return (
      <main className="grid min-h-screen place-items-center bg-neutral-200 p-6 text-neutral-900" style={{ colorScheme: 'light' }}>
        <div className="max-w-sm rounded bg-white p-8 text-center shadow-xl">
          <h1 className="font-display text-lg font-semibold">Invoice not found</h1>
          <p className="mt-2 text-sm text-neutral-600">{error}</p>
        </div>
      </main>
    );
  }
  if (!inv) return <main className="grid min-h-screen place-items-center bg-neutral-200 text-neutral-600" role="status">Loading invoice…</main>;

  const line = inv.status === 'paid' ? 'Paid in full. Thank you.'
    : inv.status === 'void' ? 'This invoice was cancelled. Nothing is owing.'
      : `${money(inv.balanceCents)} due ${fmtDate(inv.dueDate, { month: 'long', day: 'numeric', year: 'numeric' })}`;

  return (
    <main className="min-h-screen bg-neutral-200 px-3 py-6 text-neutral-900 sm:py-10 print:bg-white print:p-0" style={{ colorScheme: 'light' }}>
      <div className="mx-auto max-w-[8.5in]">
        <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-4 px-1">
          <div>
            <h1 className="font-display text-xl font-semibold">{line}</h1>
            {inv.displayStatus === 'overdue' && <p className="text-sm font-medium text-red-700">This invoice is past due.</p>}
          </div>
          <div className="flex gap-2">
            <button onClick={() => window.print()} className="btn border border-neutral-400 bg-white text-neutral-900 hover:bg-neutral-50"><Printer className="h-4 w-4" /> Print</button>
            <a href={`/api/public/invoices/${token}/pdf`} download={`${inv.number}.pdf`} className="btn bg-neutral-900 text-white hover:bg-black"><Download className="h-4 w-4" /> Download PDF</a>
          </div>
        </div>
        <InvoicePaper inv={inv} />
        {inv.payments.length > 0 && (
          <p className="no-print mt-4 px-1 text-sm text-neutral-700">
            Payments received: {inv.payments.map((p) => `${money(p.amountCents)} on ${fmtDate(p.date)}`).join(', ')}
          </p>
        )}
        <p className="no-print mt-4 px-1 text-sm text-neutral-600">
          Questions about this invoice? Contact {inv.from.name}{inv.from.phone && ` at ${inv.from.phone}`}{inv.from.email && <> or <a className="underline" href={`mailto:${inv.from.email}?subject=${encodeURIComponent(`Invoice ${inv.number}`)}`}>{inv.from.email}</a></>}.
        </p>
      </div>
    </main>
  );
}
