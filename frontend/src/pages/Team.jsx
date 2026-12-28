import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { AlertTriangle, Copy, KeyRound, ShieldAlert, Sparkles, UserPlus, Users } from 'lucide-react';
import { BugSpinner, Field, Input, Meter, Modal, PageHeader, Select } from '../components/ui';
import {
  errorMessage, useAddMemberMutation, useResetMemberPasswordMutation, useTeamQuery, useUpdateMemberMutation, useUsageQuery,
} from '../lib/api';
import { selectIsAdmin } from '../lib/authSlice';
import { fmtDateTime } from '../lib/format';

function TempPassword({ value, onClose, name }) {
  return (
    <Modal open={!!value} onClose={onClose} title="Temporary password" footer={<button className="btn-primary" onClick={onClose}>Done</button>}>
      <p className="text-sm text-fog-400">Give this to {name} in person or by text. It is shown only once, and they will be asked to change it at first sign-in.</p>
      <div className="mt-4 flex items-center gap-2 rounded-xl bg-ink-950 p-3 font-mono text-lg ring-1 ring-sentry-400/30">
        <span className="flex-1 select-all">{value}</span>
        <button className="rounded-lg p-2 text-fog-400 hover:text-fog-100" onClick={() => { navigator.clipboard.writeText(value); toast.success('Copied'); }} aria-label="Copy password">
          <Copy className="h-4 w-4" />
        </button>
      </div>
    </Modal>
  );
}

function AddMember({ open, onClose, onCreated }) {
  const [add, { isLoading }] = useAddMemberMutation();
  const [form, setForm] = useState({ name: '', email: '', role: 'technician', licenceNumber: '', phone: '' });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    try {
      const res = await add(form).unwrap();
      onCreated(res);
      setForm({ name: '', email: '', role: 'technician', licenceNumber: '', phone: '' });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  return (
    <Modal open={open} onClose={onClose} title="Add a team member">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name" required><Input required value={form.name} onChange={set('name')} /></Field>
        <Field label="Email" required><Input type="email" required value={form.email} onChange={set('email')} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Role">
            <Select value={form.role} onChange={set('role')}>
              <option value="technician">Technician</option>
              <option value="admin">Administrator</option>
            </Select>
          </Field>
          <Field label="Licence / certificate no."><Input value={form.licenceNumber} onChange={set('licenceNumber')} /></Field>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" disabled={isLoading}>{isLoading ? 'Adding…' : 'Add member'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Team() {
  const isAdmin = useSelector(selectIsAdmin);
  const me = useSelector((s) => s.auth.user);
  const { data, isLoading } = useTeamQuery(undefined, { skip: !isAdmin });
  const { data: usage } = useUsageQuery(undefined, { skip: !isAdmin });
  const [update] = useUpdateMemberMutation();
  const [reset] = useResetMemberPasswordMutation();
  const [adding, setAdding] = useState(false);
  const [temp, setTemp] = useState(null);

  if (!isAdmin) return <Navigate to="/app" replace />;
  if (isLoading || !data) return <BugSpinner label="Loading team" />;

  const patch = async (u, body, msg) => {
    try {
      await update({ id: u.id, ...body }).unwrap();
      toast.success(msg);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const byUser = new Map((usage?.byUser || []).map((u) => [u.userId, u]));

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Team"
        title="Team & AI usage"
        actions={
          <button className="btn-primary" onClick={() => setAdding(true)} disabled={data.seats.used >= data.seats.limit}>
            <UserPlus className="h-4 w-4" /> Add member
          </button>
        }
      >
        {data.seats.used} of {data.seats.limit} seats in use. Deactivating someone signs them out everywhere immediately.
      </PageHeader>

      {usage && (
        <div className="mb-4 grid gap-4 md:grid-cols-[1fr_1.3fr]">
          <div className="card space-y-4 p-5">
            <div className="flex items-center gap-2 font-display font-semibold"><Sparkles className="h-4 w-4 text-lime-glow" /> AI summaries · {usage.month}</div>
            <Meter label="Company total" used={usage.orgUsed} limit={usage.orgLimit} />
            <p className="text-xs text-fog-400">
              Saved summaries are reused at no cost while a record is unchanged. Each person is also limited per day (set per person below).
              {usage.provider === 'mock' && ' Running in demo mode (no AI provider key configured).'}
            </p>
          </div>
          <div className="card p-5">
            <div className="mb-3 flex items-center gap-2 font-display font-semibold"><ShieldAlert className="h-4 w-4 text-amber-glow" /> Flagged & blocked attempts</div>
            {usage.flagged?.length ? (
              <ul className="max-h-40 space-y-2 overflow-auto text-sm">
                {usage.flagged.map((f, i) => (
                  <li key={i} className="flex gap-2">
                    <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${f.outcome === 'blocked' ? 'text-pest-400' : 'text-amber-glow'}`} />
                    <div>
                      <span className="font-medium">{f.user}</span> <span className="text-fog-400">· {f.outcome} · {fmtDateTime(f.at)}</span>
                      <div className="text-xs text-fog-400">{f.reason}</div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-fog-400">Nothing suspicious this month.</p>
            )}
          </div>
        </div>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-white/5 text-left text-xs text-fog-400">
              <th className="px-5 py-3 font-medium">Person</th>
              <th className="px-3 py-3 font-medium">Role</th>
              <th className="px-3 py-3 font-medium">Licence no.</th>
              <th className="px-3 py-3 font-medium" title="Paid generations this month / distinct records">AI this month</th>
              <th className="px-3 py-3 font-medium">Daily AI limit</th>
              <th className="px-5 py-3 text-right font-medium">Access</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {data.items.map((u) => {
              const us = byUser.get(u.id);
              const heavy = us && us.perRecord > 1.5;
              const self = u.id === me.id;
              return (
                <tr key={u.id} className={u.active ? '' : 'opacity-50'}>
                  <td className="px-5 py-3">
                    <div className="font-medium">{u.name}{self && <span className="text-fog-400"> (you)</span>}</div>
                    <div className="text-xs text-fog-400">{u.email} · last sign-in {u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : 'never'}</div>
                  </td>
                  <td className="px-3 py-3">
                    {u.role === 'owner' || self ? (
                      <span className="capitalize">{u.role}</span>
                    ) : (
                      <select className="input py-1.5" value={u.role} onChange={(e) => patch(u, { role: e.target.value }, 'Role updated')}>
                        <option value="technician">Technician</option>
                        <option value="admin">Admin</option>
                      </select>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    {u.role === 'owner' ? (
                      <span className="font-mono text-fog-300">{u.licenceNumber || '—'}</span>
                    ) : (
                      <Input className="w-36 py-1.5 font-mono" defaultValue={u.licenceNumber}
                        onBlur={(e) => e.target.value !== u.licenceNumber && patch(u, { licenceNumber: e.target.value }, 'Licence number saved')} />
                    )}
                  </td>
                  <td className="px-3 py-3">
                    {us ? (
                      <div>
                        <span className="font-mono">{us.generated}</span>
                        <span className="text-fog-400"> / {us.records} rec.</span>
                        {us.blocked > 0 && <span className="ml-2 chip bg-pest-500/10 text-pest-400">{us.blocked} blocked</span>}
                        {heavy && <div className="text-xs text-amber-glow">High re-roll rate</div>}
                      </div>
                    ) : (
                      <span className="text-fog-400">0</span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    {u.role === 'owner' ? (
                      <span className="text-fog-400">Default</span>
                    ) : (
                      <Input type="number" min="0" max="500" className="w-24 py-1.5" placeholder="Default" defaultValue={u.aiDailyLimit ?? ''}
                        onBlur={(e) => {
                          const v = e.target.value === '' ? null : Number(e.target.value);
                          if (v !== u.aiDailyLimit) patch(u, { aiDailyLimit: v }, 'AI limit updated');
                        }} />
                    )}
                  </td>
                  <td className="px-5 py-3 text-right">
                    {u.role !== 'owner' && !self && (
                      <div className="flex justify-end gap-2">
                        <button className="rounded-lg p-2 text-fog-400 hover:bg-white/5 hover:text-fog-100" title="Reset password" aria-label={`Reset password for ${u.name}`}
                          onClick={async () => {
                            if (!window.confirm(`Reset ${u.name}'s password? They will be signed out.`)) return;
                            try { const r = await reset(u.id).unwrap(); setTemp({ value: r.tempPassword, name: u.name }); } catch (err) { toast.error(errorMessage(err)); }
                          }}>
                          <KeyRound className="h-4 w-4" />
                        </button>
                        <button className={u.active ? 'btn-danger py-1.5' : 'btn-ghost py-1.5'}
                          onClick={() => patch(u, { active: !u.active }, u.active ? `${u.name} deactivated and signed out` : `${u.name} reactivated`)}>
                          {u.active ? 'Deactivate' : 'Reactivate'}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {data.items.length === 1 && (
        <p className="mt-4 flex items-center gap-2 text-sm text-fog-400"><Users className="h-4 w-4" /> Add your technicians so each record carries their own licence number.</p>
      )}

      <AddMember open={adding} onClose={() => setAdding(false)} onCreated={(res) => { setAdding(false); setTemp({ value: res.tempPassword, name: res.user.name }); }} />
      <TempPassword value={temp?.value} name={temp?.name} onClose={() => setTemp(null)} />
    </div>
  );
}
