import { useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { Printer, Wallet, Undo2, TrendingUp, Receipt, ShoppingBag, CheckCircle2 } from 'lucide-react';
import { useApi } from '../lib/api.js';
import { peso, fmtDate, fmtDateTime, fmtShortDate, signedKg, todayISO, daysAgoISO, monthStartISO } from '../lib/format.js';
import { PageHeader, Badge, Loadable, StatCard } from '../components/ui.jsx';

const TABS = [
  { id: 'sales', label: 'Sales report' },
  { id: 'orders', label: 'Order report' },
  { id: 'members', label: 'Member report' },
];
const PRESETS = [
  { label: 'Today', from: () => todayISO() },
  { label: 'Last 7 days', from: () => daysAgoISO(6) },
  { label: 'This month', from: () => monthStartISO() },
  { label: 'Last 90 days', from: () => daysAgoISO(89) },
];

function DateRange({ range, setRange }) {
  return (
    <div className="range-bar no-print">
      <label className="field inline">
        <span className="field-label">From</span>
        <input type="date" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value })} />
      </label>
      <label className="field inline">
        <span className="field-label">To</span>
        <input type="date" value={range.to} min={range.from} max={todayISO()} onChange={(e) => setRange({ ...range, to: e.target.value })} />
      </label>
      <div className="segmented" role="group" aria-label="Date presets">
        {PRESETS.map((p) => (
          <button key={p.label} type="button" className={range.from === p.from() && range.to === todayISO() ? 'active' : ''} onClick={() => setRange({ from: p.from(), to: todayISO() })}>
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function SalesReport({ range }) {
  const { data, loading, error, reload } = useApi(range.from && range.to ? `/reports/sales?from=${range.from}&to=${range.to}` : null);
  return (
    <Loadable loading={loading && !data} error={error} onRetry={reload}>
      {data && (
        <div className="stack">
          <div className="stat-grid stat-grid-6 reports-summary">
            <StatCard label="Gross sales" value={peso(data.summary.gross_sales)} icon={Wallet} />
            <StatCard label="Refunds" value={peso(data.summary.refunds)} icon={Undo2} tone={data.summary.refunds ? 'red' : 'ink'} />
            <StatCard label="Net sales" value={peso(data.summary.net_sales)} icon={TrendingUp} tone="green" />
            <StatCard label="Payments" value={data.summary.payment_count} icon={Receipt} />
            <StatCard label="Orders placed" value={data.summary.orders_placed} icon={ShoppingBag} />
            <StatCard label="Orders completed" value={data.summary.orders_completed} icon={CheckCircle2} tone="green" />
          </div>
          <section className="card">
            <h2>Daily sales</h2>
            <Loadable empty={!data.daily.length} emptyText="No payments in this period.">
              <div className="no-print">
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={data.daily} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke="#eceef1" vertical={false} />
                    <XAxis dataKey="summary_date" tickFormatter={fmtShortDate} tick={{ fontSize: 12, fill: '#5e646c' }} tickLine={false} axisLine={false} />
                    <YAxis tickFormatter={(v) => `₱${v / 1000}k`} tick={{ fontSize: 12, fill: '#5e646c' }} tickLine={false} axisLine={false} width={48} />
                    <Tooltip formatter={(v, n) => [peso(v), n]} labelFormatter={fmtDate} contentStyle={{ borderRadius: 10, fontSize: 13 }} />
                    <Bar dataKey="net_sales" name="Net sales" fill="#1f5fbf" radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Date</th><th className="num">Payments</th><th className="num">Gross</th><th className="num">Refunds</th><th className="num">Net</th></tr></thead>
                  <tbody>
                    {data.daily.map((d) => (
                      <tr key={d.summary_date}>
                        <td>{fmtDate(d.summary_date)}</td>
                        <td className="num">{d.payment_count}</td>
                        <td className="num">{peso(d.gross_sales)}</td>
                        <td className="num">{peso(d.refunds)}</td>
                        <td className="num"><strong>{peso(d.net_sales)}</strong></td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr><td>Total</td><td className="num">{data.summary.payment_count}</td><td className="num">{peso(data.summary.gross_sales)}</td><td className="num">{peso(data.summary.refunds)}</td><td className="num">{peso(data.summary.net_sales)}</td></tr>
                  </tfoot>
                </table>
              </div>
            </Loadable>
          </section>
          <section className="card">
            <h2>Sales by program <span className="muted small">(completed orders placed in this period)</span></h2>
            <Loadable empty={!data.programs.length} emptyText="No completed orders in this period.">
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Program</th><th className="num">Units sold</th><th className="num">Revenue</th></tr></thead>
                  <tbody>
                    {data.programs.map((p) => (
                      <tr key={p.program_id}><td>{p.program_name}</td><td className="num">{p.units_sold}</td><td className="num">{peso(p.revenue)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Loadable>
          </section>
        </div>
      )}
    </Loadable>
  );
}

function OrderReport({ range }) {
  const [status, setStatus] = useState('');
  const { data, loading, error, reload } = useApi(`/reports/orders?from=${range.from}&to=${range.to}${status ? `&status=${status}` : ''}`);
  return (
    <div className="stack">
      <div className="toolbar no-print">
        <label className="field inline">
          <span className="field-label">Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {['Pending', 'Processing', 'Completed', 'Cancelled'].map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
      </div>
      <Loadable loading={loading && !data} error={error} onRetry={reload}>
        {data && (
          <>
            <div className="chips">
              {data.byStatus.map((s) => (
                <div key={s.order_status} className="chip-stat">
                  <Badge>{s.order_status}</Badge>
                  <strong>{s.orders}</strong>
                  <span className="muted small">{peso(s.amount)}</span>
                </div>
              ))}
            </div>
            <section className="card flush">
              <Loadable empty={!data.orders.length} emptyText="No orders in this period.">
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Order</th><th>Date</th><th>Member</th><th>Programs</th><th>Processed by</th><th className="num">Total</th><th className="num">Balance</th><th>Status</th></tr></thead>
                    <tbody>
                      {data.orders.map((o) => (
                        <tr key={o.order_id}>
                          <td>#{o.order_id}</td>
                          <td className="nowrap">{fmtDateTime(o.order_date)}</td>
                          <td>{o.member_name}</td>
                          <td className="small">{o.items}</td>
                          <td>{o.staff_name || '—'}</td>
                          <td className="num">{peso(o.total_amount)}</td>
                          <td className="num">{o.order_status === 'Cancelled' ? '—' : peso(o.balance)}</td>
                          <td><Badge>{o.order_status}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Loadable>
            </section>
          </>
        )}
      </Loadable>
    </div>
  );
}

function MemberReport() {
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const params = new URLSearchParams({ ...(type && { type }), ...(status && { status }) }).toString();
  const { data, loading, error, reload } = useApi(`/reports/members${params ? `?${params}` : ''}`);
  return (
    <div className="stack">
      <div className="toolbar no-print">
        <label className="field inline">
          <span className="field-label">Type</span>
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All types</option>
            {['Regular', 'Premium', 'Student'].map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        <label className="field inline">
          <span className="field-label">Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {['Active', 'Pending', 'Delinquent', 'Inactive'].map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
      </div>
      <Loadable loading={loading && !data} error={error} onRetry={reload}>
        {data && (
          <>
            <div className="chips">
              {['Active', 'Pending', 'Delinquent', 'Inactive'].map((s) => (
                <div key={s} className="chip-stat"><Badge>{s}</Badge><strong>{data.counts[s] || 0}</strong></div>
              ))}
              <div className="chip-stat"><span className="muted small">Total</span><strong>{data.members.length}</strong></div>
            </div>
            <section className="card flush">
              <Loadable empty={!data.members.length} emptyText="No members match these filters.">
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Member</th><th>Type</th><th>Status</th><th>Registered</th><th className="num">Orders</th><th className="num">Total paid</th><th className="num">Progress logs</th><th className="num">Weight change</th><th>Last progress</th></tr></thead>
                    <tbody>
                      {data.members.map((m) => (
                        <tr key={m.member_id}>
                          <td><strong>{m.full_name}</strong><div className="muted small">{m.email_address}</div></td>
                          <td>{m.membership_type}</td>
                          <td><Badge>{m.member_status}</Badge></td>
                          <td className="nowrap">{fmtDate(m.registration_date)}</td>
                          <td className="num">{m.order_count}</td>
                          <td className="num">{peso(m.total_paid)}</td>
                          <td className="num">{m.progress_logs}</td>
                          <td className="num">{signedKg(m.weight_change)}</td>
                          <td className="nowrap">{fmtDate(m.last_progress)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Loadable>
            </section>
          </>
        )}
      </Loadable>
    </div>
  );
}

// FR 7 / Reporting module
export default function ReportsPage() {
  const [tab, setTab] = useState('sales');
  const [range, setRange] = useState({ from: daysAgoISO(89), to: todayISO() });
  const current = TABS.find((t) => t.id === tab);

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Sales, order and member reports. Use Print to save a copy as PDF."
        actions={<button type="button" className="btn btn-secondary no-print" onClick={() => window.print()}><Printer size={18} /> Print</button>}
      />
      <div className="print-only print-head">
        <h1>Beefit Gym · {current.label}</h1>
        <p>{tab !== 'members' && `Period: ${fmtDate(range.from)} to ${fmtDate(range.to)} · `}Generated {new Date().toLocaleString('en-PH')}</p>
      </div>
      <div className="tabs no-print" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {tab !== 'members' && <DateRange range={range} setRange={setRange} />}
      {tab === 'sales' && <SalesReport range={range} />}
      {tab === 'orders' && <OrderReport range={range} />}
      {tab === 'members' && <MemberReport />}
    </>
  );
}
