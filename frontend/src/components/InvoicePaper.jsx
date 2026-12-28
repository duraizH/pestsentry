import { fmtDate } from '../lib/format';
import { lineCents, money } from '../lib/money';

const LONG = { year: 'numeric', month: 'long', day: 'numeric' };
const STAMP = {
  paid: ['Paid', 'border-emerald-700 text-emerald-700'],
  void: ['Void', 'border-red-700 text-red-700'],
  overdue: ['Past due', 'border-red-700 text-red-700'],
  draft: ['Draft', 'border-neutral-400 text-neutral-500'],
};

/** The invoice as the customer sees it: white paper in the app, on the public link and in print. */
export default function InvoicePaper({ inv }) {
  const stamp = STAMP[inv.displayStatus];
  const b = inv.billTo || {};
  return (
    <article className="print-sheet rounded-sm bg-white px-6 py-8 text-neutral-900 shadow-2xl sm:px-10 sm:py-10" style={{ colorScheme: 'light' }}>
      <header className="flex flex-wrap items-start justify-between gap-6 border-b border-neutral-300 pb-6">
        <div className="min-w-0">
          <div className="font-display text-xl font-bold [overflow-wrap:anywhere]">{inv.from?.name}</div>
          {[inv.from?.address, inv.from?.phone, inv.from?.email].filter(Boolean).map((l) => <div key={l} className="text-sm [overflow-wrap:anywhere] text-neutral-600">{l}</div>)}
        </div>
        <div className="sm:text-right">
          <div className="font-display text-xl font-bold">Invoice</div>
          <div className="text-sm text-neutral-600">{inv.number || 'Number added when sent'}</div>
          {stamp && <div className={`mt-2 inline-block -rotate-3 rounded border-2 px-2.5 py-0.5 text-sm font-bold ${stamp[1]}`}>{stamp[0]}</div>}
        </div>
      </header>

      <div className="mt-6 grid gap-6 text-sm sm:grid-cols-3">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h2 className="text-neutral-500">Bill to</h2>
          <div className="font-medium">{b.name}</div>
          {b.contactName && b.contactName !== b.name && <div>{b.contactName}</div>}
          {b.address && <div className="text-neutral-600">{b.address}</div>}
          {b.email && <div className="[overflow-wrap:anywhere] text-neutral-600">{b.email}</div>}
        </div>
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h2 className="text-neutral-500">Service address</h2>
          <div>{inv.serviceAddress || 'Same as billing'}</div>
        </div>
        <dl className="grid grid-cols-[auto_1fr] content-start gap-x-3">
          <dt className="text-neutral-500">Issued</dt><dd>{fmtDate(inv.issueDate, LONG)}</dd>
          <dt className="text-neutral-500">Due</dt><dd className="font-medium">{fmtDate(inv.dueDate, LONG)}</dd>
        </dl>
      </div>

      <table className="mt-8 w-full text-left text-sm tabular-nums">
        <thead>
          <tr className="border-b border-neutral-900 text-neutral-500">
            <th scope="col" className="py-2 pr-3 font-normal">Description</th>
            <th scope="col" className="hidden py-2 pr-3 text-right font-normal sm:table-cell">Qty</th>
            <th scope="col" className="hidden py-2 pr-3 text-right font-normal sm:table-cell">Price</th>
            <th scope="col" className="py-2 text-right font-normal">Amount</th>
          </tr>
        </thead>
        <tbody>
          {inv.items.map((i, n) => (
            <tr key={n} className="avoid-break border-b border-neutral-200 align-top">
              <td className="py-3 pr-3">
                <span className="[overflow-wrap:anywhere] whitespace-pre-line">{i.description}</span>
                {i.taxable === false && inv.taxLines?.length > 0 && <span className="text-neutral-500"> (no tax)</span>}
                {i.quantity !== 1 && <div className="text-neutral-500 sm:hidden">{i.quantity} × {money(i.unitCents)}</div>}
              </td>
              <td className="hidden py-3 pr-3 text-right sm:table-cell">{i.quantity}</td>
              <td className="hidden py-3 pr-3 text-right sm:table-cell">{money(i.unitCents)}</td>
              <td className="py-3 text-right whitespace-nowrap">{money(lineCents(i))}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="avoid-break mt-4 ml-auto grid w-full max-w-xs grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 text-sm tabular-nums">
        <dt className="text-neutral-600">Subtotal</dt><dd className="text-right">{money(inv.subtotalCents)}</dd>
        {inv.discountCents > 0 && <><dt className="text-neutral-600">Discount</dt><dd className="text-right">−{money(inv.discountCents)}</dd></>}
        {inv.taxLines.map((t, n) => (
          <div key={n} className="contents">
            <dt className="text-neutral-600">{t.name} {t.rate}%{t.number && <span className="block text-xs">No. {t.number}</span>}</dt>
            <dd className="text-right">{money(t.cents)}</dd>
          </div>
        ))}
        <dt className="border-t border-neutral-900 pt-2 font-semibold">Total</dt><dd className="border-t border-neutral-900 pt-2 text-right font-semibold">{money(inv.totalCents)}</dd>
        {inv.paidCents > 0 && (
          <>
            <dt className="text-neutral-600">Paid</dt><dd className="text-right">−{money(inv.paidCents)}</dd>
            <dt className="font-semibold">Balance due</dt><dd className="text-right font-semibold">{money(inv.balanceCents)}</dd>
          </>
        )}
      </dl>

      {inv.paymentInstructions && inv.balanceCents > 0 && inv.status !== 'void' && (
        <section className="avoid-break mt-8 rounded bg-emerald-50 p-4 text-sm">
          <h2 className="font-semibold text-emerald-900">How to pay</h2>
          <p className="mt-1 [overflow-wrap:anywhere] whitespace-pre-line">{inv.paymentInstructions}</p>
        </section>
      )}
      {inv.notes && (
        <section className="avoid-break mt-6 text-sm">
          <h2 className="text-neutral-500">Notes</h2>
          <p className="mt-1 [overflow-wrap:anywhere] whitespace-pre-line">{inv.notes}</p>
        </section>
      )}
    </article>
  );
}
