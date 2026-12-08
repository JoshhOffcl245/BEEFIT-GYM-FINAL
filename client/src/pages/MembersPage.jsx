import { useState } from 'react';
import { Plus, Pencil, Trash2, Search, Eye } from 'lucide-react';
import { api, useApi } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDate, todayISO, signedKg } from '../lib/format.js';
import { useToast } from '../components/Toast.jsx';
import { PageHeader, Badge, Field, FormError, Modal, ConfirmDialog, Loadable } from '../components/ui.jsx';
import { ProgressView } from './ProgressPage.jsx';
import { MEMBERSHIP_TYPES, passwordProblem } from './RegisterPage.jsx';

function MemberForm({ member, onClose, onSaved }) {
  const [form, setForm] = useState({
    full_name: member?.full_name || '',
    email_address: member?.email_address || '',
    contact_number: member?.contact_number || '',
    date_of_birth: member?.date_of_birth || '',
    membership_type: member?.membership_type || 'Regular',
    password: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const problem = (!member || form.password) && passwordProblem(form.password);
    if (problem) return setError(problem);
    setBusy(true);
    setError('');
    try {
      await api(member ? `/members/${member.member_id}` : '/members', { method: member ? 'PUT' : 'POST', body: form });
      onSaved(member ? 'Member updated.' : `${form.full_name} registered.`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title={member ? 'Edit member' : 'Add member'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" form="member-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save member'}</button>
        </>
      }
    >
      <form id="member-form" className="form" onSubmit={submit}>
        <FormError message={error} />
        <Field label="Full name">
          <input required minLength={2} maxLength={100} value={form.full_name} onChange={set('full_name')} />
        </Field>
        <Field label="Email address">
          <input type="email" required maxLength={100} value={form.email_address} onChange={set('email_address')} />
        </Field>
        <div className="form-grid">
          <Field label="Contact number">
            <input type="tel" maxLength={20} pattern="\+?[0-9\s\-]{7,20}" value={form.contact_number} onChange={set('contact_number')} />
          </Field>
          <Field label="Date of birth">
            <input type="date" max={todayISO()} value={form.date_of_birth} onChange={set('date_of_birth')} />
          </Field>
          <Field label="Membership type">
            <select value={form.membership_type} onChange={set('membership_type')}>
              {MEMBERSHIP_TYPES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </Field>
          <Field label={member ? 'New password' : 'Password'} hint={member ? 'Leave blank to keep the current password' : '8+ characters, letters and numbers'}>
            <input type="password" required={!member} minLength={8} maxLength={72} autoComplete="new-password" value={form.password} onChange={set('password')} />
          </Field>
        </div>
      </form>
    </Modal>
  );
}

function MemberDetail({ memberId, onClose }) {
  const { data: m, loading, error } = useApi(`/members/${memberId}`);
  return (
    <Modal title={m ? m.full_name : 'Member'} onClose={onClose} wide>
      <Loadable loading={loading && !m} error={error}>
        {m && (
          <div className="stack">
            <dl className="details details-row">
              <dt>Status</dt><dd><Badge>{m.member_status}</Badge></dd>
              <dt>Type</dt><dd><Badge>{m.membership_type}</Badge></dd>
              <dt>Email</dt><dd>{m.email_address}</dd>
              <dt>Contact</dt><dd>{m.contact_number || '—'}</dd>
              <dt>Member since</dt><dd>{fmtDate(m.registration_date)}</dd>
              <dt>Weight change</dt><dd>{signedKg(m.weight_change)}</dd>
            </dl>
            <ProgressView memberId={memberId} readOnly />
          </div>
        )}
      </Loadable>
    </Modal>
  );
}

// User Management module: staff view members and their progress; admins add, edit and delete
export default function MembersPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const { data, loading, error, reload } = useApi(`/members${search ? `?q=${encodeURIComponent(search)}` : ''}`);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const saved = (msg) => { setEditing(null); toast.success(msg); reload(); };

  return (
    <>
      <PageHeader
        title="Members"
        subtitle={isAdmin ? 'Manage member accounts and view their progress.' : 'Look up members and view their progress records.'}
        actions={isAdmin && <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}><Plus size={18} /> Add member</button>}
      />
      <div className="toolbar">
        <form className="search" onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); }}>
          <Search size={18} aria-hidden="true" />
          <input type="search" placeholder="Search name, email or username" value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setSearch(''); }} aria-label="Search members" />
        </form>
      </div>
      <section className="card flush">
        <Loadable loading={loading && !data} error={error} onRetry={reload} empty={data && !data.length} emptyText="No members found.">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Member</th><th>Contact</th><th>Type</th><th>Status</th><th className="num">Orders</th><th>Registered</th><th className="actions-col">Actions</th></tr>
              </thead>
              <tbody>
                {data?.map((m) => (
                  <tr key={m.member_id}>
                    <td><strong>{m.full_name}</strong><div className="muted small">{m.email_address}</div></td>
                    <td>{m.contact_number || '—'}</td>
                    <td><Badge>{m.membership_type}</Badge></td>
                    <td><Badge>{m.member_status}</Badge></td>
                    <td className="num">{m.order_count}</td>
                    <td>{fmtDate(m.registration_date)}</td>
                    <td className="actions-col">
                      <button type="button" className="icon-btn" onClick={() => setViewing(m.member_id)} aria-label={`View ${m.full_name}`}><Eye size={16} /></button>
                      {isAdmin && (
                        <>
                          <button type="button" className="icon-btn" onClick={() => setEditing(m)} aria-label={`Edit ${m.full_name}`}><Pencil size={16} /></button>
                          <button type="button" className="icon-btn danger" onClick={() => setDeleting(m)} aria-label={`Delete ${m.full_name}`}><Trash2 size={16} /></button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Loadable>
      </section>
      {editing && <MemberForm member={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
      {viewing && <MemberDetail memberId={viewing} onClose={() => setViewing(null)} />}
      {deleting && (
        <ConfirmDialog
          title="Delete member"
          message={`Delete ${deleting.full_name}? Their unpaid orders and progress records will also be deleted. This cannot be undone. Members with payment history can't be deleted.`}
          confirmLabel="Delete member"
          danger
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api(`/members/${deleting.member_id}`, { method: 'DELETE' });
            toast.success(`${deleting.full_name} deleted.`);
            reload();
          }}
        />
      )}
    </>
  );
}
