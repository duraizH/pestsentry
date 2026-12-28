import { useState } from 'react';
import { useDispatch } from 'react-redux';
import toast from 'react-hot-toast';
import { Field, Input, Modal } from './ui';
import { errorMessage, useChangePasswordMutation } from '../lib/api';
import { tokenRefreshed } from '../lib/authSlice';

export default function ChangePasswordModal({ forced = false, onClose }) {
  const [change, { isLoading, error }] = useChangePasswordMutation();
  const dispatch = useDispatch();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const mismatch = form.confirm && form.confirm !== form.newPassword;

  const submit = async (e) => {
    e.preventDefault();
    if (mismatch) return;
    try {
      const data = await change({ currentPassword: form.currentPassword, newPassword: form.newPassword }).unwrap();
      dispatch(tokenRefreshed(data));
      toast.success('Password updated. Other devices were signed out.');
      onClose && onClose();
    } catch {
      /* shown below */
    }
  };

  return (
    <Modal open title={forced ? 'Choose your own password' : 'Change password'} onClose={forced ? () => {} : onClose}>
      {forced && <p className="mb-4 text-sm text-fog-400">You signed in with a temporary password from your administrator. Set your own to continue.</p>}
      <form onSubmit={submit} className="space-y-4">
        <Field label={forced ? 'Temporary password' : 'Current password'}>
          <Input type="password" required value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} />
        </Field>
        <Field label="New password" hint="At least 10 characters">
          <Input type="password" required minLength={10} value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} />
        </Field>
        <Field label="Confirm new password" error={mismatch ? 'Passwords do not match' : null}>
          <Input type="password" required invalid={!!mismatch} value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
        </Field>
        {error && <p className="text-sm text-pest-400">{errorMessage(error)}</p>}
        <div className="flex justify-end gap-2 pt-2">
          {!forced && <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>}
          <button className="btn-primary" disabled={isLoading || mismatch}>{isLoading ? 'Saving…' : 'Save password'}</button>
        </div>
      </form>
    </Modal>
  );
}
