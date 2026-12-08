import { useState } from 'react';
import { useApi } from '../lib/api.js';
import { fmtDateTime } from '../lib/format.js';
import { PageHeader, Loadable } from '../components/ui.jsx';

const TABLES = [
  { value: '', label: 'All' },
  { value: 'orders', label: 'Orders' },
  { value: 'payment', label: 'Payments' },
  { value: 'program', label: 'Programs' },
  { value: 'member', label: 'Members' },
  { value: 'staff', label: 'Staff' },
];

// Accountability trail written by triggers (program changes) and procedures (orders, payments, registrations)
export default function AuditPage() {
  const [table, setTable] = useState('');
  const { data, loading, error, reload } = useApi(`/audit${table ? `?table=${table}` : ''}`);

  return (
    <>
      <PageHeader title="Audit Log" subtitle="Who did what and when: registrations, orders, payments, program changes and deletions." />
      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Filter by record type">
          {TABLES.map((t) => (
            <button key={t.value || 'all'} type="button" className={table === t.value ? 'active' : ''} onClick={() => setTable(t.value)}>{t.label}</button>
          ))}
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={reload}>Refresh</button>
      </div>
      <section className="card flush">
        <Loadable loading={loading && !data} error={error} onRetry={reload} empty={data && !data.length} emptyText="No activity recorded yet.">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>When</th><th>Action</th><th>Record</th><th>Details</th><th>By</th></tr></thead>
              <tbody>
                {data?.map((a) => (
                  <tr key={a.log_id}>
                    <td className="nowrap">{fmtDateTime(a.logged_at)}</td>
                    <td><span className="code">{a.action}</span></td>
                    <td className="nowrap">{a.table_name} #{a.record_id}</td>
                    <td>{a.details}</td>
                    <td>{a.actor_name || `${a.actor_type} #${a.actor_id}`}<div className="muted small">{a.actor_type}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Loadable>
      </section>
    </>
  );
}
