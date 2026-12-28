import { Link, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { ArrowLeft, Printer } from 'lucide-react';
import { LogoMark } from '../components/Logo';
import { BugSpinner } from '../components/ui';
import { useRecordQuery } from '../lib/api';
import { SERVICE_TYPES, VISIT_TYPES, fmtAddress, fmtDate, fmtDateTime } from '../lib/format';

function Block({ title, children }) {
  return (
    <section className="avoid-break mt-7">
      <h2 className="mb-2 border-b border-neutral-200 pb-1 text-[11px] font-semibold tracking-[0.16em] text-emerald-700 uppercase">{title}</h2>
      {children}
    </section>
  );
}

function Row({ k, v }) {
  return (
    <div className="flex gap-3 py-0.5 text-sm">
      <span className="w-40 shrink-0 text-neutral-500">{k}</span>
      <span className="text-neutral-900">{v || '—'}</span>
    </div>
  );
}

// Customer-facing service report. Light, print-first layout: the browser's
// "Save as PDF" produces the PDF, so there is no server-side rendering cost.
export default function ReportPrint() {
  const { id } = useParams();
  const { org } = useSelector((s) => s.auth);
  const { data: r, isLoading } = useRecordQuery(id);
  if (isLoading || !r) return <BugSpinner label="Preparing report" className="min-h-screen" />;
  const n = r.narrative || {};

  return (
    <div className="min-h-screen bg-neutral-200 py-8 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-[8.5in] items-center justify-between px-4">
        <Link to={`/app/records/${r.id}`} className="inline-flex items-center gap-1 text-sm text-neutral-700 hover:text-black">
          <ArrowLeft className="h-4 w-4" /> Back to record
        </Link>
        <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-xl bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-black">
          <Printer className="h-4 w-4" /> Print / Save as PDF
        </button>
      </div>

      <article className="print-sheet mx-auto max-w-[8.5in] bg-white px-12 py-10 text-neutral-900 shadow-2xl" style={{ colorScheme: 'light' }}>
        <header className="flex items-start justify-between gap-6 border-b-2 border-neutral-900 pb-5">
          <div>
            <div className="text-2xl font-bold tracking-tight" style={{ fontFamily: 'Space Grotesk, Inter, sans-serif' }}>{r.operator?.companyName || org?.name}</div>
            <div className="mt-1 text-xs text-neutral-600">
              {[org?.address, org?.phone, org?.email].filter(Boolean).join(' · ')}
            </div>
            <div className="mt-1 text-xs text-neutral-600">Operator licence: {r.operator?.licenceNumber || org?.operatorLicenceNumber || '—'}</div>
          </div>
          <div className="text-right">
            <div className="text-[11px] font-semibold tracking-[0.16em] text-neutral-500 uppercase">Pest control service report</div>
            <div className="mt-1 font-mono text-lg font-semibold">{r.jobNumber}</div>
            <div className="text-xs text-neutral-600">{fmtDate(r.service?.date, { dateStyle: 'long' })}</div>
            {r.status === 'void' && <div className="mt-1 text-sm font-bold text-red-600">VOID</div>}
            {r.status === 'draft' && <div className="mt-1 text-sm font-bold text-amber-600">DRAFT: not final</div>}
          </div>
        </header>

        <div className="mt-6 grid grid-cols-2 gap-8">
          <div>
            <h2 className="mb-1 text-[11px] font-semibold tracking-[0.16em] text-emerald-700 uppercase">Service address</h2>
            <p className="text-sm">{fmtAddress(r.site)}</p>
            <p className="text-sm text-neutral-600">{SERVICE_TYPES[r.serviceType]}{r.premisesDescription ? ` · ${r.premisesDescription}` : ''}</p>
          </div>
          <div>
            <h2 className="mb-1 text-[11px] font-semibold tracking-[0.16em] text-emerald-700 uppercase">Customer</h2>
            <p className="text-sm">{r.customer?.name || '—'}</p>
            <p className="text-sm text-neutral-600">{[r.customer?.phone, r.customer?.email].filter(Boolean).join(' · ')}</p>
          </div>
        </div>

        <Block title="Visit">
          <Row k="Visit type" v={VISIT_TYPES[r.service?.visitType]} />
          <Row k="Time on site" v={[r.service?.startTime, r.service?.endTime].filter(Boolean).join(' – ')} />
          <Row k="Target pest(s)" v={(r.service?.targetPests || []).join(', ')} />
          <Row k="Activity level" v={r.service?.activityLevel && r.service.activityLevel[0].toUpperCase() + r.service.activityLevel.slice(1)} />
        </Block>

        {n.summary && (
          <Block title="Summary">
            <p className="text-sm leading-relaxed">{n.summary}</p>
            {n.findings?.length > 0 && <ul className="mt-2 list-disc pl-5 text-sm">{n.findings.map((f) => <li key={f}>{f}</li>)}</ul>}
          </Block>
        )}

        {(r.service?.observations || r.service?.conduciveConditions) && (
          <Block title="Inspection findings">
            {r.service?.observations && <p className="text-sm">{r.service.observations}</p>}
            {r.service?.conduciveConditions && <p className="mt-1 text-sm"><span className="text-neutral-500">Conducive conditions: </span>{r.service.conduciveConditions}</p>}
          </Block>
        )}

        <Block title="Products applied">
          {r.applications?.length ? (
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-neutral-300 text-[11px] text-neutral-500 uppercase">
                  <th className="py-1.5 pr-2 font-semibold">Product</th>
                  <th className="py-1.5 pr-2 font-semibold">PCP Reg. No.</th>
                  <th className="py-1.5 pr-2 font-semibold">Amount</th>
                  <th className="py-1.5 pr-2 font-semibold">Method</th>
                  <th className="py-1.5 font-semibold">Where placed</th>
                </tr>
              </thead>
              <tbody>
                {r.applications.map((a, i) => (
                  <tr key={i} className="border-b border-neutral-100 align-top">
                    <td className="py-2 pr-2">
                      <div className="font-medium">{a.productName}</div>
                      {a.activeIngredient && <div className="text-xs text-neutral-500">{a.activeIngredient}</div>}
                    </td>
                    <td className="py-2 pr-2 font-mono">{a.pcpNumber}</td>
                    <td className="py-2 pr-2 whitespace-nowrap">{a.amount} {a.unit}{a.concentration ? <div className="text-xs text-neutral-500">{a.concentration}</div> : null}</td>
                    <td className="py-2 pr-2">{a.method}</td>
                    <td className="py-2">{a.locations}{a.areaTreated ? <div className="text-xs text-neutral-500">{a.areaTreated}</div> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-neutral-600">No pest control products were applied.</p>
          )}
          {r.nonChemical?.length > 0 && <p className="mt-2 text-sm"><span className="text-neutral-500">Non-chemical measures: </span>{r.nonChemical.join(', ')}</p>}
        </Block>

        <Block title="Precautions for occupants">
          <Row k="Re-entry" v={r.customerPrecautions?.reentryInterval} />
          <Row k="Instructions" v={r.customerPrecautions?.instructions} />
          {n.customerNote && <p className="mt-2 rounded border border-amber-300 bg-amber-50 p-2 text-sm">{n.customerNote}</p>}
        </Block>

        {(n.recommendations?.length > 0 || r.followUp?.required) && (
          <Block title="Next steps">
            {n.recommendations?.length > 0 && <ul className="list-disc pl-5 text-sm">{n.recommendations.map((f) => <li key={f}>{f}</li>)}</ul>}
            {r.followUp?.required && <p className="mt-2 text-sm font-medium">Follow-up visit: {fmtDate(r.followUp.date, { dateStyle: 'long' })} {r.followUp.notes ? `· ${r.followUp.notes}` : ''}</p>}
          </Block>
        )}

        {r.notes && (
          <Block title="Technician notes">
            <p className="text-sm whitespace-pre-line">{r.notes}</p>
          </Block>
        )}

        <div className="avoid-break mt-10 grid grid-cols-2 gap-10">
          <div>
            <div className="h-16 border-b border-neutral-400" />
            <div className="mt-1 text-sm font-medium">{r.applicator?.name}</div>
            <div className="text-xs text-neutral-600">Technician · Licence {r.applicator?.licenceNumber || '—'}</div>
          </div>
          <div>
            <div className="flex h-16 items-end border-b border-neutral-400">
              {r.signature?.image && <img src={r.signature.image} alt="Customer signature" className="h-16 object-contain" />}
            </div>
            <div className="mt-1 text-sm font-medium">{r.signature?.name || r.customer?.name || 'Customer'}</div>
            <div className="text-xs text-neutral-600">{r.signature?.signedAt ? `Signed ${fmtDateTime(r.signature.signedAt)}` : 'Customer acknowledgement'}</div>
          </div>
        </div>

        <footer className="mt-10 flex items-center justify-between border-t border-neutral-200 pt-3 text-[10px] text-neutral-500">
          <span>
            {r.status === 'completed'
              ? `Record locked ${fmtDateTime(r.completedAt)} · retained until ${fmtDate(r.retainUntil)} (${r.compliance?.rules?.name})`
              : 'This record has not been completed.'}
            {r.amendments?.length ? ` · ${r.amendments.length} amendment(s) on file` : ''}
          </span>
          <span className="flex items-center gap-1"><LogoMark className="h-3.5 w-3.5" /> PestSentry</span>
        </footer>
      </article>
    </div>
  );
}
