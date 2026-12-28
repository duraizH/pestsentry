import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Contact, Import, Plus } from 'lucide-react';
import { BugSpinner, EmptyState, PageHeader, Select } from '../components/ui';
import { Badge, Pager, SearchBox, TabNav } from '../components/business';
import { useListParams } from '../lib/useListParams';
import { CustomerModal } from '../components/CustomerModals';
import { errorMessage, useCustomersQuery, useImportCustomersMutation } from '../lib/api';
import { CUSTOMER_STATUS, CUSTOMER_TYPES, fmtDate } from '../lib/format';
import { money } from '../lib/money';

const TABS = [['', 'All'], ['active', 'Active'], ['lead', 'Leads'], ['inactive', 'Inactive'], ['archived', 'Archived']];

export default function Customers() {
  const navigate = useNavigate();
  const [params, setParam] = useListParams();
  const [adding, setAdding] = useState(false);
  const get = (k) => params.get(k) || '';
  const page = Number(get('page') || 1);
  const query = Object.fromEntries(Object.entries({ page, q: get('q'), status: get('status'), tag: get('tag') }).filter(([, v]) => v));
  const { data, isLoading, isFetching, error } = useCustomersQuery(query);
  const [importAll, { isLoading: importing }] = useImportCustomersMutation();
  const onSearch = useCallback((v) => setParam('q', v), [setParam]);
  const filtered = get('q') || get('status') || get('tag');

  const runImport = async () => {
    try {
      const r = await importAll().unwrap();
      toast.success(`${r.created} customer${r.created === 1 ? '' : 's'} added from ${r.linked} service record${r.linked === 1 ? '' : 's'}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div>
      <PageHeader title="Customers" actions={<button className="btn-primary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add customer</button>}>
        Contacts, locations, service history and what they owe.
      </PageHeader>

      {data?.unlinkedRecords > 0 && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sentry-400/20 bg-sentry-400/5 px-4 py-3 text-sm">
          <span>{data.unlinkedRecords} service record{data.unlinkedRecords === 1 ? ' names a customer who is' : 's name customers who are'} not linked here yet.</span>
          <button className="btn-ghost" disabled={importing} onClick={runImport}><Import className="h-4 w-4" /> {importing ? 'Linking…' : 'Link them now'}</button>
        </div>
      )}

      <TabNav label="Customer status" tabs={TABS} value={get('status')} onChange={(v) => setParam('status', v)} />
      <div className="my-4 flex flex-col gap-3 sm:flex-row">
        <SearchBox label="Search customers" placeholder="Name, email, phone or address" value={get('q')} onChange={onSearch} />
        {data?.tags.length > 0 && (
          <Select aria-label="Filter by tag" className="sm:w-44" value={get('tag')} onChange={(e) => setParam('tag', e.target.value)}>
            <option value="">All tags</option>{data.tags.map((t) => <option key={t}>{t}</option>)}
          </Select>
        )}
      </div>

      {isLoading ? <BugSpinner label="Loading customers" /> : error ? <p role="alert" className="text-pest-400">{errorMessage(error)}</p> : !data.items.length ? (
        <EmptyState icon={Contact} title={filtered ? 'No customers match' : 'No customers yet'} action={!filtered && <button className="btn-primary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add customer</button>}>
          {filtered ? 'Try a different search or filter.' : 'Add your first customer to start invoicing and sending reminders.'}
        </EmptyState>
      ) : (
        <div className={`card table-wrap transition ${isFetching ? 'opacity-70' : ''}`} tabIndex={0} role="region" aria-label="Customer list">
          <table className="table">
            <thead><tr><th scope="col">Name</th><th scope="col" className="hidden md:table-cell">Contact</th><th scope="col" className="hidden sm:table-cell">Last service</th><th scope="col" className="num">Owing</th></tr></thead>
            <tbody>
              {data.items.map((c) => (
                <tr key={c.id} className="row-link hover:bg-white/[0.03]">
                  <td>
                    <Link to={`/app/customers/${c.id}`} className="font-medium hover:text-sentry-300">{c.name}</Link>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-fog-400">
                      {CUSTOMER_TYPES[c.type]}
                      {c.status !== 'active' && <Badge map={CUSTOMER_STATUS} value={c.status} />}
                      {c.tags.map((t) => <span key={t} className="chip bg-white/5 text-fog-300">{t}</span>)}
                    </div>
                  </td>
                  <td className="hidden text-fog-300 md:table-cell"><div>{c.email || <span className="text-fog-400">No email</span>}</div><div className="text-xs text-fog-400">{c.phone}</div></td>
                  <td className="hidden whitespace-nowrap text-fog-300 sm:table-cell">{c.lastService ? fmtDate(c.lastService) : <span className="text-fog-400">None yet</span>}</td>
                  <td className="num">{c.balanceCents > 0 ? money(c.balanceCents) : <span className="text-fog-400">$0.00</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager data={data} page={page} noun="customers" onPage={(p) => setParam('page', String(p))} />
      {adding && <CustomerModal onClose={() => setAdding(false)} onSaved={(c) => navigate(`/app/customers/${c.id}`)} />}
    </div>
  );
}
