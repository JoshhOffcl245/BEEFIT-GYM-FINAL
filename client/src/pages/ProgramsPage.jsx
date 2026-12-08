import { useState } from 'react';
import { Plus, Pencil, Trash2, Search } from 'lucide-react';
import { api, useApi } from '../lib/api.js';
import { peso, fmtDate } from '../lib/format.js';
import { useToast } from '../components/Toast.jsx';
import { useAuth } from '../lib/auth.jsx';
import { PageHeader, Badge, Field, FormError, Modal, ConfirmDialog, Loadable } from '../components/ui.jsx';

function ProgramForm({ program, onClose, onSaved }) {
  const [form, setForm] = useState({
    program_name: program?.program_name || '',
    description: program?.description || '',
    price: program?.price ?? '',
    duration_weeks: program?.duration_weeks ?? 4,
    availability: program?.availability || 'Available',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(program ? `/programs/${program.program_id}` : '/programs', { method: program ? 'PUT' : 'POST', body: form });
      onSaved(program ? `${form.program_name} updated.` : `${form.program_name} added to the catalog.`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title={program ? 'Edit program' : 'Add program'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" form="program-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save program'}</button>
        </>
      }
    >
      <form id="program-form" className="form" onSubmit={submit}>
        <FormError message={error} />
        <Field label="Program name">
          <input required minLength={3} maxLength={100} value={form.program_name} onChange={set('program_name')} />
        </Field>
        <Field label="Description">
          <textarea rows={3} maxLength={2000} value={form.description} onChange={set('description')} />
        </Field>
        <div className="form-grid">
          <Field label="Price (₱)">
            <input type="number" required min="1" max="1000000" step="0.01" inputMode="decimal" value={form.price} onChange={set('price')} />
          </Field>
          <Field label="Duration (weeks)">
            <input type="number" required min="1" max="104" step="1" value={form.duration_weeks} onChange={set('duration_weeks')} />
          </Field>
          <Field label="Availability" full>
            <select value={form.availability} onChange={set('availability')}>
              <option>Available</option>
              <option>Unavailable</option>
            </select>
          </Field>
        </div>
        {program && <p className="muted small">Price and availability changes are recorded in the audit log under your name.</p>}
      </form>
    </Modal>
  );
}

// FR 6 / Services Management module
export default function ProgramsPage() {
  const toast = useToast();
  const { canManagePrograms } = useAuth();
  const { data, loading, error, reload } = useApi('/programs');
  const [editing, setEditing] = useState(null); // null | 'new' | program
  const [deleting, setDeleting] = useState(null);
  const [q, setQ] = useState('');

  const rows = (data || []).filter((p) => p.program_name.toLowerCase().includes(q.trim().toLowerCase()));
  const saved = (msg) => { setEditing(null); toast.success(msg); reload(); };

  return (
    <>
      <PageHeader
        title="Programs"
        subtitle={canManagePrograms ? 'Add and edit the programs members can order.' : 'The programs members can order. Managers and admins can change them.'}
        actions={canManagePrograms && <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}><Plus size={18} /> Add program</button>}
      />
      <div className="toolbar">
        <label className="search">
          <Search size={18} aria-hidden="true" />
          <input type="search" placeholder="Search programs" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search programs" />
        </label>
      </div>
      <section className="card flush">
        <Loadable loading={loading && !data} error={error} onRetry={reload} empty={data && !rows.length} emptyText="No programs found.">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Program</th><th className="num">Price</th><th className="num">Weeks</th><th>Availability</th><th className="num">Ordered</th><th>Managed by</th>{canManagePrograms && <th className="actions-col">Actions</th>}</tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.program_id}>
                    <td><strong>{p.program_name}</strong><div className="muted small clamp">{p.description}</div></td>
                    <td className="num">{peso(p.price)}</td>
                    <td className="num">{p.duration_weeks}</td>
                    <td><Badge>{p.availability}</Badge></td>
                    <td className="num">{p.times_ordered}</td>
                    <td>{p.managed_by || '—'}<div className="muted small">{fmtDate(p.updated_at?.slice(0, 10))}</div></td>
                    {canManagePrograms && (
                      <td className="actions-col">
                        <button type="button" className="icon-btn" onClick={() => setEditing(p)} aria-label={`Edit ${p.program_name}`}><Pencil size={16} /></button>
                        <button type="button" className="icon-btn danger" onClick={() => setDeleting(p)} aria-label={`Delete ${p.program_name}`}><Trash2 size={16} /></button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Loadable>
      </section>
      {editing && <ProgramForm program={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
      {deleting && (
        <ConfirmDialog
          title="Delete program"
          message={`Delete "${deleting.program_name}" from the catalog? Programs that already have orders cannot be deleted. Set them to Unavailable instead.`}
          confirmLabel="Delete"
          danger
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api(`/programs/${deleting.program_id}`, { method: 'DELETE' });
            toast.success(`${deleting.program_name} deleted.`);
            reload();
          }}
        />
      )}
    </>
  );
}
