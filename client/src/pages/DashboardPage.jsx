import { Link } from 'react-router-dom';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { Activity, CheckCircle2, TriangleAlert, CircleMinus, Scale, Timer, ShoppingBag, Clock, Loader, Wallet, Users, Dumbbell, HandCoins, ArrowRight, Plus, ReceiptText } from 'lucide-react';
import { useApi } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { peso, fmtDate, fmtDateTime, fmtShortDate, kg, signedKg } from '../lib/format.js';
import { PageHeader, StatCard, Badge, Loadable } from '../components/ui.jsx';
import ProgressChart from '../components/ProgressChart.jsx';

const STATUS_HELP = {
  Active: 'You have a paid program that is still running.',
  Pending: 'You have an order waiting for payment at the front desk.',
  Delinquent: 'One of your orders has been unpaid for more than 7 days. Please pay it at the front desk.',
  Inactive: 'You have no running program. Browse the programs to sign up for one.',
};
const STATUS_ICON = { Active: CheckCircle2, Pending: Clock, Delinquent: TriangleAlert, Inactive: CircleMinus };

function MemberDashboard({ data, name }) {
  const { stats, recentOrders, progress } = data;
  const StatusIcon = STATUS_ICON[stats.member_status] || Activity;
  return (
    <>
      <PageHeader
        title={`Hi, ${name.split(' ')[0]}!`}
        subtitle="Your workouts, orders and membership status."
        actions={<Link to="/progress" className="btn btn-primary"><Plus size={18} /> Log progress</Link>}
      />
      <div className={`status-banner status-${stats.member_status.toLowerCase()}`}>
        <StatusIcon size={20} aria-hidden="true" />
        <div>
          <strong>Membership status: {stats.member_status}</strong>
          <span>{STATUS_HELP[stats.member_status]}</span>
        </div>
      </div>
      <div className="stat-grid">
        <StatCard label="Current weight" value={kg(stats.latest_weight)} icon={Scale} />
        <StatCard label="Weight change" value={signedKg(stats.weight_change)} hint="since your first record" icon={Activity} />
        <StatCard label="Workouts (30 days)" value={stats.workouts_30d} hint={`${stats.minutes_30d} minutes total`} icon={Timer} />
        <StatCard label="Open orders" value={stats.open_orders} icon={ShoppingBag} tone={stats.open_orders ? 'yellow' : 'ink'} />
      </div>
      <div className="grid-2">
        <section className="card">
          <div className="card-head">
            <h2>Recent progress</h2>
            <Link to="/progress" className="link">Log progress <ArrowRight size={14} /></Link>
          </div>
          <Loadable empty={!progress.length} emptyText="No progress records yet. Log your first workout!">
            <ProgressChart records={progress} height={240} />
          </Loadable>
        </section>
        <section className="card">
          <div className="card-head">
            <h2>Recent orders</h2>
            <Link to="/orders" className="link">All orders <ArrowRight size={14} /></Link>
          </div>
          <Loadable empty={!recentOrders.length} emptyText="No orders yet.">
            <ul className="list">
              {recentOrders.map((o) => (
                <li key={o.order_id} className="list-row">
                  <div>
                    <strong>Order #{o.order_id}</strong>
                    <span className="muted small">{fmtDate(o.order_date)}</span>
                  </div>
                  <div className="list-end">
                    <span>{peso(o.total_amount)}</span>
                    <Badge>{o.order_status}</Badge>
                  </div>
                </li>
              ))}
            </ul>
          </Loadable>
          <Link to="/catalog" className="btn btn-primary btn-block mt">Browse programs</Link>
        </section>
      </div>
    </>
  );
}

function StaffDashboard({ data, user, canViewReports }) {
  const { stats, recentOrders, sales } = data;
  return (
    <>
      <PageHeader
        title={`Good day, ${user.name.split(' ')[0]}`}
        subtitle={`${user.role} view of today's orders, sales and unpaid balances.`}
        actions={<Link to="/orders" className="btn btn-primary"><ReceiptText size={18} /> Process orders</Link>}
      />
      <div className="stat-grid stat-grid-6">
        <StatCard label="Pending orders" value={stats.pending_orders} icon={Clock} tone={stats.pending_orders ? 'yellow' : 'ink'} />
        <StatCard label="Processing" value={stats.processing_orders} icon={Loader} tone={stats.processing_orders ? 'blue' : 'ink'} />
        <StatCard label="Net sales today" value={peso(stats.sales_today)} icon={Wallet} tone="green" />
        <StatCard label="Unpaid balances" value={peso(stats.receivables)} icon={HandCoins} tone={stats.receivables > 0 ? 'red' : 'ink'} />
        <StatCard label="Members" value={stats.members} icon={Users} />
        <StatCard label="Available programs" value={stats.active_programs} icon={Dumbbell} />
      </div>
      <div className="grid-2">
        <section className="card chart-card">
          <div className="card-head">
            <h2>Net sales, last 30 days</h2>
            {canViewReports && <Link to="/reports" className="link">Reports <ArrowRight size={14} /></Link>}
          </div>
          <Loadable empty={!sales.length} emptyText="No sales in the last 30 days.">
            <div className="chart-fill">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sales} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid stroke="#eceef1" vertical={false} />
                <XAxis dataKey="summary_date" tickFormatter={fmtShortDate} tick={{ fontSize: 12, fill: '#5e646c' }} tickLine={false} axisLine={false} />
                <YAxis tickFormatter={(v) => `₱${v / 1000}k`} tick={{ fontSize: 12, fill: '#5e646c' }} tickLine={false} axisLine={false} width={48} />
                <Tooltip formatter={(v) => [peso(v), 'Net sales']} labelFormatter={fmtDate} contentStyle={{ borderRadius: 10, fontSize: 13 }} />
                <Bar dataKey="net_sales" fill="#1f5fbf" radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
            </div>
          </Loadable>
        </section>
        <section className="card">
          <div className="card-head">
            <h2>Latest orders</h2>
            <Link to="/orders" className="link">Process orders <ArrowRight size={14} /></Link>
          </div>
          <ul className="list">
            {recentOrders.map((o) => (
              <li key={o.order_id} className="list-row">
                <div>
                  <strong>#{o.order_id} · {o.member_name}</strong>
                  <span className="muted small">{fmtDateTime(o.order_date)}</span>
                </div>
                <div className="list-end">
                  <span>{peso(o.total_amount)}</span>
                  <Badge>{o.order_status}</Badge>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

export default function DashboardPage() {
  const { user, canViewReports } = useAuth();
  const { data, loading, error, reload } = useApi('/dashboard');
  return (
    <Loadable loading={loading && !data} error={error} onRetry={reload}>
      {data && (data.kind === 'member'
        ? <MemberDashboard data={data} name={user.name} />
        : <StaffDashboard data={data} user={user} canViewReports={canViewReports} />)}
    </Loadable>
  );
}
