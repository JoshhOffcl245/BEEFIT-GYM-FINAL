import { useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { api, useApi } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDate } from '../lib/format.js';
import { useToast } from '../components/Toast.jsx';
import { PageHeader, Badge, Field, FormError, Modal, ConfirmDialog, Loadable } from '../components/ui.jsx';
import { passwordProblem } from './RegisterPage.jsx';

const ROLES = ['Trainer', 'Cashier', 'Manager', 'Admin'];
const ROLE_ACCESS = {
  Trainer: 'Programs, orders and members (view only)',
  Cashier: 'Orders and payments; programs and members (view)',
  Manager: 'Everything staff can do, plus reports',
  Admin: 'Full access: accounts, reports and audit log',
};

function StaffForm({ staff, onClose, onSaved }) {
  const [form, setForm] = useState({
    full_name: staff?.full_name || '',
    contact_number: staff?.contact_number || '',
    email_address: staff?.email_address || '',
    role: staff?.role || 'Trainer',
    username: staff?.username || '',
    password: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const problem = (!staff || form.password) && passwordProblem(form.password);
    if (problem) return setError(problem);
    setBusy(true);
    setError('');
    try {
      await api(staff ? `/staff/${staff.staff_id}` : '/staff', { method: staff ? 'PUT' : 'POST', body: form });
      onSaved(staff ? 'Staff account updated.' : `${form.full_name} added as ${form.role}.`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title={staff ? 'Edit staff account' : 'Add staff account'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" form="staff-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save account'}</button>
        </>
      }
    >
      <form id="staff-form" className="form" onSubmit={submit}>
        <FormError message={error} />
        <Field label="Full name">
          <input required minLength={2} maxLength={100} value={form.full_name} onChange={set('full_name')} />
        </Field>
        <div className="form-grid">
          <Field label="Email address">
            <input type="email" required maxLength={100} value={form.email_address} onChange={set('email_address')} />
          </Field>
          <Field label="Contact number">
            <input type="tel" required maxLength={20} pattern="\+?[0-9\s\-]{7,20}" value={form.contact_number} onChange={set('contact_number')} />
          </Field>
          <Field label="Username">
            <input required minLength={3} maxLength={50} pattern="[A-Za-z0-9._]+" title="Letters, numbers, dots and underscores" value={form.username} onChange={set('username')} />
          </Field>
          <Field label="Role" hint={ROLE_ACCESS[form.role]}>
            <select value={form.role} onChange={set('role')}>
              {ROLES.map((r) => <option key={r}>{r}</option>)}
            </select>
          </Field>
          <Field label={staff ? 'New password' : 'Password'} hint={staff ? 'Leave blank to keep the current password' : '8+ characters, letters and numbers'} full>
            <input type="password" required={!staff} minLength={8} maxLength={72} autoComplete="new-password" value={form.password} onChange={set('password')} />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

// FR 8: administrators manage staff accounts and access permissions (role)
export default function StaffPage() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useApi('/staff');
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const saved = (msg) => { setEditing(null); toast.success(msg); reload(); };

  return (
    <>
      <PageHeader
        title="Staff Accounts"
        subtitle="Add staff and choose their role to control what they can access."
        actions={<button type="button" className="btn btn-primary" onClick={() => setEditing('new')}><Plus size={18} /> Add staff</button>}
      />
      <section className="card flush">
        <Loadable loading={loading && !data} error={error} onRetry={reload} empty={data && !data.length} emptyText="No staff accounts yet. Use Add staff to create one.">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Name</th><th>Username</th><th>Contact</th><th>Role</th><th>Since</th><th className="actions-col">Actions</th></tr>
              </thead>
              <tbody>
                {data?.map((s) => (
                  <tr key={s.staff_id}>
                    <td><strong>{s.full_name}</strong>{s.staff_id === user.id && <span className="muted small"> (you)</span>}<div className="muted small">{s.email_address}</div></td>
                    <td>{s.username}</td>
                    <td>{s.contact_number}</td>
                    <td><Badge>{s.role}</Badge></td>
                    <td>{fmtDate(s.created_at?.slice(0, 10))}</td>
                    <td className="actions-col">
                      <button type="button" className="icon-btn" onClick={() => setEditing(s)} aria-label={`Edit ${s.full_name}`}><Pencil size={16} /></button>
                      <button type="button" className="icon-btn danger" disabled={s.staff_id === user.id} onClick={() => setDeleting(s)} aria-label={`Delete ${s.full_name}`}><Trash2 size={16} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Loadable>
      </section>
      {editing && <StaffForm staff={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
      {deleting && (
        <ConfirmDialog
          title="Delete staff account"
          message={`Delete ${deleting.full_name}'s account? Programs and orders they handled are kept.`}
          confirmLabel="Delete account"
          danger
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api(`/staff/${deleting.staff_id}`, { method: 'DELETE' });
            toast.success(`${deleting.full_name}'s account deleted.`);
            reload();
          }}
        />
      )}
    </>
  );
}
