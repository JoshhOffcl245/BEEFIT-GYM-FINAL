import { useState } from 'react';
import { Link } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { todayISO } from '../lib/format.js';
import { useToast } from '../components/Toast.jsx';
import { Field, FormError } from '../components/ui.jsx';
import { AuthShell } from './LoginPage.jsx';

export const MEMBERSHIP_TYPES = ['Regular', 'Premium', 'Student'];

// Mirrors the server rules so mistakes are caught before submitting
export function passwordProblem(pw) {
  if (pw.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Password must contain both letters and numbers.';
  return '';
}

export default function RegisterPage() {
  const { saveSession } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    full_name: '', email: '', password: '', confirm_password: '',
    contact_number: '', date_of_birth: '', membership_type: 'Regular',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const problem = passwordProblem(form.password) || (form.password !== form.confirm_password ? 'Passwords do not match.' : '');
    if (problem) return setError(problem);
    setBusy(true);
    setError('');
    try {
      const session = await api('/auth/register', { method: 'POST', body: form });
      saveSession(session);
      toast.success(`Welcome to Beefit, ${session.user.name}!`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Create your account"
      subtitle="Only your name, email and a password are required."
      footer={<>Already a member? <Link to="/login">Log in</Link></>}
    >
      <form className="form" onSubmit={submit}>
        <FormError message={error} />
        <Field label="Full name *">
          <input required minLength={2} maxLength={100} autoComplete="name" value={form.full_name} onChange={set('full_name')} />
        </Field>
        <Field label="Email address *">
          <input type="email" required maxLength={100} autoComplete="email" value={form.email} onChange={set('email')} />
        </Field>
        <div className="form-grid">
          <Field label="Password *" hint="8+ characters, letters and numbers">
            <input type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={form.password} onChange={set('password')} />
          </Field>
          <Field label="Confirm password *">
            <input type="password" required autoComplete="new-password" value={form.confirm_password} onChange={set('confirm_password')} />
          </Field>
        </div>
        <details className="optional-fields">
          <summary>Optional details</summary>
          <div className="form-grid">
            <Field label="Contact number">
              <input type="tel" maxLength={20} pattern="\+?[0-9\s\-]{7,20}" placeholder="09XXXXXXXXX" value={form.contact_number} onChange={set('contact_number')} />
            </Field>
            <Field label="Date of birth">
              <input type="date" max={todayISO()} value={form.date_of_birth} onChange={set('date_of_birth')} />
            </Field>
            <Field label="Membership type" full>
              <select value={form.membership_type} onChange={set('membership_type')}>
                {MEMBERSHIP_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
          </div>
        </details>
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          <UserPlus size={18} /> {busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>
    </AuthShell>
  );
}
