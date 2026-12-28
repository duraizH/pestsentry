import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Mail, MessageSquare, NotebookPen, Phone, RotateCw, UserRound } from 'lucide-react';
import { Badge } from './business';
import { errorMessage, useRetryMessageMutation } from '../lib/api';
import { MARKETING_BLOCK, MESSAGE_KINDS, MESSAGE_STATUS, fmtDateTime } from '../lib/format';

const ICON = { email: Mail, call: Phone, sms: MessageSquare, note: NotebookPen, visit: UserRound };
const WHAT = {
  call: ['Called the customer', 'Call from the customer'], sms: ['Texted the customer', 'Text from the customer'],
  visit: ['Met in person', 'Met in person'], note: ['Internal note', 'Internal note'], email: ['Email to the customer', 'Email from the customer'],
};

/** Contact history. Each row opens to show the full text. */
export default function MessageList({ items, showCustomer }) {
  const [retry, { isLoading }] = useRetryMessageMutation();
  const again = async (id) => {
    try {
      const r = await retry(id).unwrap();
      if (r.status === 'failed' || r.error) toast.error(`Still not sent: ${r.error}`);
      else toast.success('Sent');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  return (
    <ul className="card divide-y divide-white/5 overflow-hidden">
      {items.map((m) => {
        const Icon = ICON[m.channel];
        const title = m.subject || WHAT[m.channel][m.direction === 'inbound' ? 1 : 0];
        return (
          <li key={m.id}>
            <details className="group">
              <summary className="flex cursor-pointer list-none flex-wrap items-start gap-x-3 gap-y-1.5 sm:flex-nowrap px-5 py-4 hover:bg-white/[0.03] [&::-webkit-details-marker]:hidden">
                <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-fog-400" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{showCustomer && m.customer ? `${m.customer.name}: ` : ''}{title}</div>
                  <div className="truncate text-sm text-fog-400 group-open:hidden">{m.body}</div>
                </div>
                <div className="flex w-full shrink-0 items-center gap-2 pl-7 text-xs text-fog-400 sm:w-auto sm:flex-col sm:items-end sm:gap-1 sm:pl-0">
                  <time className="whitespace-nowrap" dateTime={m.sentAt || m.createdAt}>{fmtDateTime(m.sentAt || m.createdAt)}</time>
                  {m.status !== 'logged' && <Badge map={MESSAGE_STATUS} value={m.status} />}
                </div>
              </summary>
              <div className="space-y-3 px-5 pb-5 pl-12 text-sm">
                <p className="max-w-prose break-words whitespace-pre-line text-fog-100">{m.body}</p>
                {m.error && <p className={m.status === 'failed' ? 'text-pest-400' : 'text-amber-glow'}>{MARKETING_BLOCK[m.error] || m.error}</p>}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-fog-400">
                  {m.to && <span>To {m.to}</span>}
                  {m.channel === 'email' && m.status !== 'logged' && <span>{MESSAGE_KINDS[m.kind]}</span>}
                  <span>{m.byName === 'Automatic' ? 'Sent automatically' : `By ${m.byName || 'unknown'}`}</span>
                  {m.customer && showCustomer && <Link className="text-sentry-400 hover:underline" to={`/app/customers/${m.customer.id}`}>Open customer</Link>}
                  {m.invoice && <Link className="text-sentry-400 hover:underline" to={`/app/invoices/${m.invoice.id}`}>Open {m.invoice.number || 'invoice'}</Link>}
                  {m.status === 'failed' && <button className="btn-ghost px-3 py-1.5" disabled={isLoading} onClick={() => again(m.id)}><RotateCw className="h-3.5 w-3.5" /> Try again</button>}
                </div>
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
