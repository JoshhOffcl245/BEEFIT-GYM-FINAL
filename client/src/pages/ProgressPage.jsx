import { useState } from 'react';
import { Plus, Pencil, Trash2, Scale, Timer, TrendingDown, CalendarDays } from 'lucide-react';
import { api, useApi } from '../lib/api.js';
import { fmtDate, todayISO, kg, signedKg } from '../lib/format.js';
import { useToast } from '../components/Toast.jsx';
import { PageHeader, Field, FormError, Modal, ConfirmDialog, Loadable, StatCard } from '../components/ui.jsx';
import ProgressChart from '../components/ProgressChart.jsx';

function ProgressForm({ record, onClose, onSaved }) {
  const [form, setForm] = useState({
    date_recorded: record?.date_recorded || todayISO(),
    weight_kg: record?.weight_kg ?? '',
    workout_duration_min: record?.workout_duration_min ?? '',
    notes: record?.notes || '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    if (form.weight_kg === '' && form.workout_duration_min === '') return setError('Enter at least a weight or a workout duration.');
    setBusy(true);
    setError('');
    try {
      const path = record ? `/progress/${record.progress_id}` : '/progress';
      await api(path, { method: record ? 'PUT' : 'POST', body: form });
      onSaved(record ? 'Progress record updated.' : 'Progress logged. Keep it up!');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title={record ? 'Edit progress record' : 'Log progress'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" form="progress-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </>
      }
    >
      <form id="progress-form" className="form" onSubmit={submit}>
        <FormError message={error} />
        <Field label="Date">
          <input type="date" required max={todayISO()} value={form.date_recorded} onChange={set('date_recorded')} />
        </Field>
        <div className="form-grid">
          <Field label="Weight (kg)" hint="20 – 350 kg">
            <input type="number" step="0.1" min="20" max="350" inputMode="decimal" value={form.weight_kg} onChange={set('weight_kg')} />
          </Field>
          <Field label="Workout duration (min)" hint="0 – 600 minutes">
            <input type="number" step="1" min="0" max="600" inputMode="numeric" value={form.workout_duration_min} onChange={set('workout_duration_min')} />
          </Field>
        </div>
        <Field label="Notes">
          <textarea rows={3} maxLength={500} value={form.notes} onChange={set('notes')} placeholder="e.g. Leg day, new squat PR" />
        </Field>
      </form>
    </Modal>
  );
}

/** Progress chart + table. Members can add/edit/delete; staff get a read-only view of one member. */
export function ProgressView({ memberId, readOnly = false }) {
  const toast = useToast();
  const { data, loading, error, reload } = useApi(memberId ? `/progress?member_id=${memberId}` : '/progress');
  const [editing, setEditing] = useState(null); // null | 'new' | record
  const [deleting, setDeleting] = useState(null);

  const records = data?.records || [];
  const weights = records.filter((r) => r.weight_kg != null);
  const totalMinutes = records.reduce((n, r) => n + (r.workout_duration_min || 0), 0);
  const saved = (msg) => { setEditing(null); toast.success(msg); reload(); };

  return (
    <Loadable loading={loading && !data} error={error} onRetry={reload}>
      {!readOnly && (
        <div className="toolbar">
          <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}><Plus size={18} /> Log progress</button>
        </div>
      )}
      <div className="stat-grid">
        <StatCard label="Latest weight" value={kg(weights.at(-1)?.weight_kg)} icon={Scale} />
        <StatCard label="Total change" value={signedKg(data?.weight_change)} hint="first vs latest weight" icon={TrendingDown} />
        <StatCard label="Records" value={records.length} icon={CalendarDays} />
        <StatCard label="Workout time" value={`${totalMinutes} min`} hint="all records" icon={Timer} />
      </div>
      <section className="card">
        <h2>Progress chart</h2>
        <Loadable empty={!records.length} emptyText={readOnly ? 'This member has not logged any progress yet.' : 'No records yet. Log your first workout to see your chart.'}>
          <ProgressChart records={records} />
        </Loadable>
      </section>
      {records.length > 0 && (
        <section className="card">
          <h2>History</h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Date</th><th className="num">Weight</th><th className="num">Workout</th><th>Notes</th>{!readOnly && <th className="actions-col">Actions</th>}</tr>
              </thead>
              <tbody>
                {[...records].reverse().map((r) => (
                  <tr key={r.progress_id}>
                    <td>{fmtDate(r.date_recorded)}</td>
                    <td className="num">{kg(r.weight_kg)}</td>
                    <td className="num">{r.workout_duration_min == null ? '—' : `${r.workout_duration_min} min`}</td>
                    <td className="muted">{r.notes || '—'}</td>
                    {!readOnly && (
                      <td className="actions-col">
                        <button type="button" className="icon-btn" onClick={() => setEditing(r)} aria-label={`Edit record from ${fmtDate(r.date_recorded)}`}><Pencil size={16} /></button>
                        <button type="button" className="icon-btn danger" onClick={() => setDeleting(r)} aria-label={`Delete record from ${fmtDate(r.date_recorded)}`}><Trash2 size={16} /></button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {editing && <ProgressForm record={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={saved} />}
      {deleting && (
        <ConfirmDialog
          title="Delete progress record"
          message={`Delete the record from ${fmtDate(deleting.date_recorded)}? This cannot be undone.`}
          confirmLabel="Delete"
          danger
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await api(`/progress/${deleting.progress_id}`, { method: 'DELETE' });
            toast.success('Progress record deleted.');
            reload();
          }}
        />
      )}
    </Loadable>
  );
}

export default function ProgressPage() {
  return (
    <>
      <PageHeader title="My Progress" subtitle="Log your weight and workouts and follow your progress over time." />
      <ProgressView />
    </>
  );
}
