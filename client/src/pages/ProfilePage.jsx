import { useEffect, useState } from 'react';
import { Save, KeyRound } from 'lucide-react';
import { api, useApi } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { fmtDate, todayISO, signedKg } from '../lib/format.js';
import { useToast } from '../components/Toast.jsx';
import { PageHeader, Field, FormError, Badge, Loadable } from '../components/ui.jsx';
import { passwordProblem } from './RegisterPage.jsx';

function PasswordForm() {
  const toast = useToast();
  const empty = { current_password: '', new_password: '', confirm_password: '' };
  const [form, setForm] = useState(empty);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const problem = passwordProblem(form.new_password) || (form.new_password !== form.confirm_password ? 'New passwords do not match.' : '');
    if (problem) return setError(problem);
    setBusy(true);
    setError('');
    try {
      await api('/profile/password', { method: 'PUT', body: form });
      setForm(empty);
      toast.success('Your password has been changed.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card form" onSubmit={submit}>
      <h2>Change password</h2>
      <FormError message={error} />
      <Field label="Current password">
        <input type="password" required autoComplete="current-password" value={form.current_password} onChange={set('current_password')} />
      </Field>
      <Field label="New password" hint="8+ characters, letters and numbers">
        <input type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={form.new_password} onChange={set('new_password')} />
      </Field>
      <Field label="Confirm new password">
        <input type="password" required autoComplete="new-password" value={form.confirm_password} onChange={set('confirm_password')} />
      </Field>
      <button type="submit" className="btn btn-secondary" disabled={busy}><KeyRound size={18} /> {busy ? 'Saving…' : 'Update password'}</button>
    </form>
  );
}

export default function ProfilePage() {
  const { saveSession } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useApi('/profile');
  const [form, setForm] = useState(null);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data) {
      setForm({
        full_name: data.full_name,
        email_address: data.email_address,
        contact_number: data.contact_number || '',
        date_of_birth: data.date_of_birth || '',
      });
    }
  }, [data]);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFormError('');
    try {
      const res = await api('/profile', { method: 'PUT', body: form });
      saveSession(res);
      await reload();
      toast.success('Profile updated.');
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="My Profile" subtitle="View and update your personal information." />
      <Loadable loading={loading && !data} error={error} onRetry={reload}>
        {data && form && (
          <div className="grid-2 align-start">
            <form className="card form" onSubmit={submit}>
              <h2>Personal information</h2>
              <FormError message={formError} />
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
              </div>
              <button type="submit" className="btn btn-primary" disabled={busy}><Save size={18} /> {busy ? 'Saving…' : 'Save changes'}</button>
            </form>
            <div className="stack">
              <section className="card">
                <h2>Membership</h2>
                <dl className="details">
                  <dt>Status</dt><dd><Badge>{data.member_status}</Badge></dd>
                  <dt>Membership type</dt><dd><Badge>{data.membership_type}</Badge></dd>
                  <dt>Username</dt><dd>{data.username}</dd>
                  <dt>Member since</dt><dd>{fmtDate(data.registration_date)}</dd>
                  <dt>Weight change</dt><dd>{signedKg(data.weight_change)}</dd>
                </dl>
                <p className="muted small">To change your membership type, please ask the front desk.</p>
              </section>
              <PasswordForm />
            </div>
          </div>
        )}
      </Loadable>
    </>
  );
}
