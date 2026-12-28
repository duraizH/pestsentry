import { useState } from 'react';
import { useSelector } from 'react-redux';
import toast from 'react-hot-toast';
import { Archive, FlaskConical, Pencil, Plus } from 'lucide-react';
import { BugSpinner, EmptyState, Field, Input, Modal, PageHeader, Select, Textarea } from '../components/ui';
import { errorMessage, useArchiveProductMutation, useProductsQuery, useSaveProductMutation } from '../lib/api';
import { selectIsAdmin } from '../lib/authSlice';
import { UNITS } from '../lib/format';

const blank = { name: '', pcpNumber: '', activeIngredient: '', formulation: '', defaultUnit: 'g', notes: '' };

export default function Products() {
  const isAdmin = useSelector(selectIsAdmin);
  const { data, isLoading } = useProductsQuery();
  const [save, { isLoading: saving }] = useSaveProductMutation();
  const [archive] = useArchiveProductMutation();
  const [editing, setEditing] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    try {
      const { id, name, pcpNumber, activeIngredient, formulation, defaultUnit, notes } = editing;
      await save({ id, name, pcpNumber, activeIngredient, formulation, defaultUnit, notes }).unwrap();
      toast.success(id ? 'Product updated' : 'Product added');
      setEditing(null);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const set = (k) => (e) => setEditing({ ...editing, [k]: e.target.value });

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Catalogue"
        title="Products"
        actions={isAdmin && <button className="btn-primary" onClick={() => setEditing(blank)}><Plus className="h-4 w-4" /> Add product</button>}
      >
        Your registered products. Technicians pick from this list, so the PCP number on every record is right.
      </PageHeader>

      {isLoading ? (
        <BugSpinner />
      ) : !data?.items.length ? (
        <EmptyState icon={FlaskConical} title="No products yet" action={isAdmin && <button className="btn-primary" onClick={() => setEditing(blank)}><Plus className="h-4 w-4" /> Add your first product</button>}>
          Add each product you use with its PCP registration number from the label.{!isAdmin && ' Ask your administrator to set this up.'}
        </EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.items.map((p) => (
            <div key={p.id} className="card flex items-start justify-between gap-4 p-5">
              <div className="min-w-0">
                <div className="font-medium">{p.name}</div>
                <div className="mt-1 flex flex-wrap gap-2 text-xs">
                  <span className={`chip font-mono ${p.pcpNumber ? 'bg-sentry-400/10 text-sentry-300' : 'bg-amber-glow/10 text-amber-glow'}`}>
                    {p.pcpNumber ? `PCP ${p.pcpNumber}` : 'No PCP number'}
                  </span>
                  {p.formulation && <span className="chip bg-white/5 text-fog-300">{p.formulation}</span>}
                </div>
                {p.activeIngredient && <div className="mt-2 text-sm text-fog-400">{p.activeIngredient}</div>}
              </div>
              {isAdmin && (
                <div className="flex shrink-0 gap-1">
                  <button className="rounded-lg p-2 text-fog-400 hover:bg-white/5 hover:text-fog-100" onClick={() => setEditing({ ...blank, ...p })} aria-label={`Edit ${p.name}`}><Pencil className="h-4 w-4" /></button>
                  <button className="rounded-lg p-2 text-fog-400 hover:bg-pest-500/10 hover:text-pest-400" aria-label={`Archive ${p.name}`}
                    onClick={async () => { if (window.confirm(`Archive ${p.name}? Past records keep their copy.`)) { await archive(p.id); toast.success('Archived'); } }}>
                    <Archive className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit product' : 'Add product'} wide>
        {editing && (
          <form onSubmit={submit} className="space-y-4">
            <Field label="Product name" required><Input required value={editing.name} onChange={set('name')} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="PCP registration no." hint="“Reg. No.” on the label, 3 to 6 digits">
                <Input inputMode="numeric" pattern="\d{3,6}" value={editing.pcpNumber} onChange={set('pcpNumber')} />
              </Field>
              <Field label="Formulation" hint="Gel, dust, EC, WP, aerosol…"><Input value={editing.formulation} onChange={set('formulation')} /></Field>
              <Field label="Active ingredient(s)"><Input value={editing.activeIngredient} onChange={set('activeIngredient')} /></Field>
              <Field label="Default unit">
                <Select value={editing.defaultUnit} onChange={set('defaultUnit')}>{UNITS.map((u) => <option key={u}>{u}</option>)}</Select>
              </Field>
            </div>
            <Field label="Notes"><Textarea className="min-h-16" value={editing.notes} onChange={set('notes')} /></Field>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => setEditing(null)}>Cancel</button>
              <button className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save product'}</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
