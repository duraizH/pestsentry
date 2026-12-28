import { useCallback, useState } from 'react';
import { MessagesSquare, NotebookPen, PenLine } from 'lucide-react';
import { BugSpinner, EmptyState, Modal, PageHeader } from '../components/ui';
import { CustomerPicker, Pager, PreviewModeNotice, SearchBox, TabNav } from '../components/business';
import { useListParams } from '../lib/useListParams';
import { ComposeModal, LogModal } from '../components/CustomerModals';
import MessageList from '../components/MessageList';
import { errorMessage, useMessagesQuery } from '../lib/api';

export default function Messages() {
  const [params, setParam] = useListParams();
  const [action, setAction] = useState(null); // 'email' | 'log'
  const [customer, setCustomer] = useState(null);
  const get = (k) => params.get(k) || '';
  const view = get('view');
  const page = Number(get('page') || 1);
  const query = { page, ...(get('q') && { q: get('q') }), ...(view === 'failed' ? { status: 'failed' } : view && { channel: view }) };
  const { data, isLoading, error } = useMessagesQuery(query, { pollingInterval: 30_000 });
  const onSearch = useCallback((v) => setParam('q', v), [setParam]);
  const close = () => { setAction(null); setCustomer(null); };

  return (
    <div>
      <PageHeader title="Messages" actions={(
        <>
          <button className="btn-ghost" onClick={() => setAction('log')}><NotebookPen className="h-4 w-4" /> Log contact</button>
          <button className="btn-primary" onClick={() => setAction('email')}><PenLine className="h-4 w-4" /> New email</button>
        </>
      )}>
        Every email, call and note, in one place. Customer replies arrive in your company inbox.
      </PageHeader>
      <PreviewModeNotice live={data?.emailLive} />
      <TabNav label="Message type" value={view} onChange={(v) => setParam('view', v)}
        tabs={[['', 'All'], ['email', 'Email'], ['call', 'Calls'], ['sms', 'Texts'], ['note', 'Notes'], ['failed', 'Failed', data?.failed]]} />
      <div className="my-4"><SearchBox label="Search messages" placeholder="Customer, subject or text" value={get('q')} onChange={onSearch} /></div>

      {isLoading ? <BugSpinner label="Loading messages" /> : error ? <p role="alert" className="text-pest-400">{errorMessage(error)}</p> : data.items.length ? <MessageList items={data.items} showCustomer /> : (
        <EmptyState icon={MessagesSquare} title={view || get('q') ? 'Nothing here' : 'No messages yet'}>
          {view === 'failed' ? 'Every email went through.' : view || get('q') ? 'Try a different search or filter.' : 'Invoices, reminders and emails you send will show up here.'}
        </EmptyState>
      )}
      <Pager data={data} page={page} noun="messages" onPage={(p) => setParam('page', String(p))} />

      <Modal open={!!action && !customer} onClose={close} title={action === 'email' ? 'Who is this email for?' : 'Who did you speak with?'}>
        <div className="min-h-72"><CustomerPicker autoFocus onPick={setCustomer} /></div>
      </Modal>
      {customer && action === 'email' && (customer.email ? <ComposeModal customer={customer} onClose={close} /> : (
        <Modal open onClose={close} title="No email address"><p className="text-sm text-fog-300">{customer.name} has no email on file. Add one on their customer page first.</p></Modal>
      ))}
      {customer && action === 'log' && <LogModal customer={customer} onClose={close} />}
    </div>
  );
}
