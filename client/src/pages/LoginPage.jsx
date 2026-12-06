import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LogIn } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { Field, FormError } from '../components/ui.jsx';
import { Logo } from '../components/Layout.jsx';

const PLATE_LEGEND = [
  ['var(--plate-yellow)', 'Pending', 'Waiting for payment'],
  ['var(--plate-blue)', 'Processing', 'Partly paid'],
  ['var(--plate-green)', 'Completed', 'Fully paid'],
  ['var(--plate-red)', 'Delinquent', 'Unpaid for over 7 days'],
];

export function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="auth-page">
      <section className="auth-hero">
        <Logo />
        <div>
          <h2>Train harder.<br />Track smarter.</h2>
          <p>Members log their progress and order programs online. Staff process orders, payments and reports in the same place.</p>
        </div>
        <div>
          <p className="legend-title">Every status has its plate colour</p>
          <ul className="plate-legend">
            {PLATE_LEGEND.map(([plate, name, meaning]) => (
              <li key={name} style={{ '--plate': plate }}>
                <span aria-hidden="true" />
                <span><strong>{name}</strong><small>{meaning}</small></span>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section className="auth-panel">
        <div className="auth-card">
          <div className="auth-card-logo"><Logo /></div>
          <h1>{title}</h1>
          <p className="muted">{subtitle}</p>
          {children}
          <p className="auth-footer">{footer}</p>
        </div>
      </section>
    </div>
  );
}

export default function LoginPage() {
  const { saveSession } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      saveSession(await api('/auth/login', { method: 'POST', body: form }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Log in with your email address and password."
      footer={<>New to Beefit? <Link to="/register">Create a member account</Link></>}
    >
      <form className="form" onSubmit={submit}>
        <FormError message={error} />
        <Field label="Email address">
          <input type="email" autoComplete="email" required value={form.email} onChange={set('email')} placeholder="you@example.com" />
        </Field>
        <Field label="Password">
          <input type="password" autoComplete="current-password" required value={form.password} onChange={set('password')} />
        </Field>
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          <LogIn size={18} /> {busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      <details className="demo-accounts">
        <summary>Demo accounts (password: Beefit@123)</summary>
        <ul>
          <li><b>Admin:</b> admin@beefit.com</li>
          <li><b>Manager:</b> liza.mendoza@beefit.com</li>
          <li><b>Cashier:</b> andrea.lim@beefit.com</li>
          <li><b>Trainer:</b> marco.delarosa@beefit.com</li>
          <li><b>Member:</b> juan.delacruz@example.com</li>
        </ul>
      </details>
    </AuthShell>
  );
}
