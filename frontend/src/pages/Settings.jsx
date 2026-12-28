import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { Building2, KeyRound, ShieldCheck, Sparkles, UserRound } from 'lucide-react';
import { Field, Input, PageHeader, Select, Toggle } from '../components/ui';
import BillingSettings from '../components/BillingSettings';
import ChangePasswordModal from '../components/ChangePasswordModal';
import { errorMessage, useReferenceQuery, useUpdateMeMutation, useUpdateOrgMutation } from '../lib/api';
import { profileUpdated, selectIsAdmin } from '../lib/authSlice';

function Card({ icon: Icon, title, children }) {
  return (
    <section className="card p-6">
      <h2 className="mb-5 flex items-center gap-2 font-display font-semibold"><Icon className="h-4 w-4 text-sentry-400" /> {title}</h2>
      {children}
    </section>
  );
}

export default function Settings() {
  const { user, org } = useSelector((s) => s.auth);
  const isAdmin = useSelector(selectIsAdmin);
  const dispatch = useDispatch();
  const { data: ref } = useReferenceQuery();
  const [updateMe, { isLoading: savingMe }] = useUpdateMeMutation();
  const [updateOrg, { isLoading: savingOrg }] = useUpdateOrgMutation();
  const [me, setMe] = useState({ name: '', phone: '', licenceNumber: '' });
  const [company, setCompany] = useState(null);
  const [pw, setPw] = useState(false);

  // Filled in once. Saving one section must not wipe what is being typed in another.
  const ready = useRef(false);
  useEffect(() => {
    if (ready.current || !user || !org) return;
    ready.current = true;
    setMe({ name: user.name, phone: user.phone || '', licenceNumber: user.licenceNumber || '' });
    setCompany({ name: org.name, province: org.province, operatorLicenceNumber: org.operatorLicenceNumber, phone: org.phone, email: org.email, address: org.address, settings: { ...org.settings } });
  }, [user, org]);

  const saveMe = async (e) => {
    e.preventDefault();
    try {
      const res = await updateMe(me).unwrap();
      dispatch(profileUpdated(res));
      toast.success('Profile saved');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const saveOrg = async (e) => {
    e?.preventDefault();
    try {
      const res = await updateOrg(company).unwrap();
      dispatch(profileUpdated(res));
      const moved = res.org && org.province !== res.org.province && res.org.billing?.taxes?.length;
      toast.success(moved ? `Saved. New invoices now use ${res.org.billing.taxes.map((t) => `${t.name} ${t.rate}%`).join(' and ')}: check it under Invoices and tax.` : 'Company settings saved', moved ? { duration: 8000 } : undefined);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const province = ref?.provinces.find((p) => p.code === company?.province);

  return (
    <div className="animate-fade-up space-y-4">
      <PageHeader eyebrow="Settings" title="Settings" />

      <Card icon={UserRound} title="Your profile">
        <form onSubmit={saveMe} className="grid gap-4 sm:grid-cols-3">
          <Field label="Name"><Input value={me.name} onChange={(e) => setMe({ ...me, name: e.target.value })} /></Field>
          <Field label="Phone"><Input value={me.phone} onChange={(e) => setMe({ ...me, phone: e.target.value })} /></Field>
          <Field label="Your licence / certificate no." hint="Printed on your reports">
            <Input className="font-mono" value={me.licenceNumber} onChange={(e) => setMe({ ...me, licenceNumber: e.target.value })} />
          </Field>
          <div className="flex gap-2 sm:col-span-3">
            <button className="btn-primary" disabled={savingMe}>Save profile</button>
            <button type="button" className="btn-ghost" onClick={() => setPw(true)}><KeyRound className="h-4 w-4" /> Change password</button>
          </div>
        </form>
      </Card>

      {isAdmin && company && (
        <>
          <Card icon={Building2} title="Company">
            <form onSubmit={saveOrg} className="grid gap-4 sm:grid-cols-2">
              <Field label="Company name"><Input value={company.name} onChange={(e) => setCompany({ ...company, name: e.target.value })} /></Field>
              <Field label="Operator licence no." hint="Your provincial operator / business licence">
                <Input className="font-mono" value={company.operatorLicenceNumber} onChange={(e) => setCompany({ ...company, operatorLicenceNumber: e.target.value })} />
              </Field>
              <Field label="Phone"><Input value={company.phone} onChange={(e) => setCompany({ ...company, phone: e.target.value })} /></Field>
              <Field label="Email"><Input type="email" value={company.email} onChange={(e) => setCompany({ ...company, email: e.target.value })} /></Field>
              <Field label="Address" className="sm:col-span-2"><Input value={company.address} onChange={(e) => setCompany({ ...company, address: e.target.value })} /></Field>
              <Field label="Default province">
                <Select value={company.province} onChange={(e) => setCompany({ ...company, province: e.target.value })}>
                  {ref?.provinces.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
                </Select>
              </Field>
              {province && (
                <div className="rounded-xl bg-ink-950/50 p-3 text-xs text-fog-400 ring-1 ring-white/5">
                  <div className="mb-1 flex items-center gap-1.5 text-fog-200"><ShieldCheck className="h-3.5 w-3.5 text-sentry-400" /> {province.authority}</div>
                  Records kept {province.retentionYears} years.{' '}
                  {province.verified === 'baseline' ? 'Using the Canadian baseline checklist. Confirm with your regulator.' : 'Rules encoded from the provincial regulation.'}
                </div>
              )}
              <div className="sm:col-span-2"><button className="btn-primary" disabled={savingOrg}>Save company</button></div>
            </form>
          </Card>

          <BillingSettings key={org.province} org={org} province={ref?.provinces.find((p) => p.code === org.province)} />

          <Card icon={Sparkles} title="AI summaries">
            <div className="space-y-5">
              <Toggle
                label="Enable AI summaries"
                description="Turn off to stop all AI usage for your company. Records and reports keep working."
                checked={company.settings.aiEnabled}
                onChange={(v) => setCompany({ ...company, settings: { ...company.settings, aiEnabled: v } })}
              />
              <Toggle
                label="Technicians can generate summaries"
                description="When off, only owners and administrators can use AI credits."
                checked={company.settings.aiForTechnicians}
                onChange={(v) => setCompany({ ...company, settings: { ...company.settings, aiForTechnicians: v } })}
              />
              <button className="btn-primary" disabled={savingOrg} onClick={saveOrg}>Save AI settings</button>
            </div>
          </Card>

          <Card icon={ShieldCheck} title="Plan">
            <div className="flex flex-wrap items-center justify-between gap-4 text-sm">
              <div>
                <div className="font-display text-xl font-semibold">{org.planDetails?.name}</div>
                <div className="text-fog-400">
                  {org.planDetails?.seats} seat(s) · {org.planDetails?.aiSummariesPerMonth} AI summaries / month · status: {org.planStatus}
                </div>
              </div>
              <a href="mailto:sales@pestsentry.app?subject=Upgrade%20plan" className="btn-ghost">Talk to us about upgrading</a>
            </div>
          </Card>
        </>
      )}
      {pw && <ChangePasswordModal onClose={() => setPw(false)} />}
    </div>
  );
}
