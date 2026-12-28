import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Plus, ReceiptText } from 'lucide-react';
import { BugSpinner, EmptyState, PageHeader } from '../components/ui';
import { Badge, Pager, SearchBox, TabNav } from '../components/business';
import { useListParams } from '../lib/useListParams';
import { errorMessage, useInvoicesQuery } from '../lib/api';
import { INVOICE_STATUS, fmtDate } from '../lib/format';
import { money } from '../lib/money';

export default function Invoices() {
  const [params, setParam] = useListParams();
  const get = (k) => params.get(k) || '';
  const page = Number(get('page') || 1);
  const query = Object.fromEntries(Object.entries({ page, q: get('q'), status: get('status') }).filter(([, v]) => v));
  const { data, isLoading, isFetching, error } = useInvoicesQuery(query);
  const onSearch = useCallback((v) => setParam('q', v), [setParam]);
  const s = data?.summary;
  const add = <Link to="/app/invoices/new" className="btn-primary"><Plus className="h-4 w-4" /> New invoice</Link>;

  return (
    <div>
      <PageHeader title="Invoices" actions={add}>
        {s && (s.outstanding ? `${money(s.outstanding)} is owing to you${s.overdue ? `, ${money(s.overdue)} of it past due` : ', none of it past due'}.` : 'Nothing is owing to you right now.')}
      </PageHeader>
      <TabNav label="Invoice status" value={get('status')} onChange={(v) => setParam('status', v)}
        tabs={[['', 'All'], ['draft', 'Drafts', s?.drafts], ['open', 'Unpaid'], ['overdue', 'Overdue', s?.overdueCount], ['paid', 'Paid'], ['void', 'Void']]} />
      <div className="my-4"><SearchBox label="Search invoices" placeholder="Number, customer or address" value={get('q')} onChange={onSearch} /></div>

      {isLoading ? <BugSpinner label="Loading invoices" /> : error ? <p role="alert" className="text-pest-400">{errorMessage(error)}</p> : !data.items.length ? (
        <EmptyState icon={ReceiptText} title={get('q') || get('status') ? 'No invoices match' : 'No invoices yet'} action={!get('q') && !get('status') && add}>
          {get('q') || get('status') ? 'Try a different search or filter.' : 'Create one here, or start from a completed service record to have it filled in.'}
        </EmptyState>
      ) : (
        <div className={`card table-wrap transition ${isFetching ? 'opacity-70' : ''}`} tabIndex={0} role="region" aria-label="Invoice list">
          <table className="table">
            <thead><tr><th scope="col">Invoice</th><th scope="col" className="hidden sm:table-cell">Issued</th><th scope="col" className="hidden md:table-cell">Due</th><th scope="col">Status</th><th scope="col" className="num hidden sm:table-cell">Total</th><th scope="col" className="num">Balance</th></tr></thead>
            <tbody>
              {data.items.map((i) => (
                <tr key={i.id} className="row-link hover:bg-white/[0.03]">
                  <td><Link to={`/app/invoices/${i.id}`} className="font-medium hover:text-sentry-300">{i.billTo.name}</Link><div className="text-xs text-fog-400">{i.number || 'No number yet'}</div></td>
                  <td className="hidden whitespace-nowrap text-fog-300 sm:table-cell">{fmtDate(i.issueDate)}</td>
                  <td className="hidden whitespace-nowrap text-fog-300 md:table-cell">{fmtDate(i.dueDate)}{i.daysOverdue > 0 && <div className="text-xs text-pest-400">{i.daysOverdue} day{i.daysOverdue === 1 ? '' : 's'} late</div>}</td>
                  <td><Badge map={INVOICE_STATUS} value={i.displayStatus} /></td>
                  <td className="num hidden text-fog-300 sm:table-cell">{money(i.totalCents)}</td>
                  <td className="num font-medium">{i.status === 'void' ? money(0) : money(i.balanceCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager data={data} page={page} noun="invoices" onPage={(p) => setParam('page', String(p))} />
    </div>
  );
}
