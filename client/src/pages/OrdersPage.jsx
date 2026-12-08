import { useState } from 'react';
import { Search, Wallet, RefreshCw, Trash2, XCircle } from 'lucide-react';
import { api, useApi } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { peso, fmtDateTime } from '../lib/format.js';
import { useToast } from '../components/Toast.jsx';
import { PageHeader, Badge, Field, FormError, Modal, ConfirmDialog, Loadable } from '../components/ui.jsx';

const STATUSES = ['Pending', 'Processing', 'Completed', 'Cancelled'];

function PaymentForm({ order, onDone }) {
  const toast = useToast();
  const [form, setForm] = useState({ amount: order.balance, payment_method: 'Cash', reference_number: '', notes: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api(`/orders/${order.order_id}/payments`, { method: 'POST', body: form });
      toast.success(res.order.balance === 0
        ? `Payment recorded. Order #${order.order_id} is fully paid and Completed.`
        : `Payment recorded. Remaining balance: ${peso(res.order.balance)}.`);
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="form panel" onSubmit={submit}>
      <h3><Wallet size={18} /> Record payment</h3>
      <FormError message={error} />
      <div className="form-grid">
        <Field label="Amount (₱)" hint={`Outstanding balance: ${peso(order.balance)}`}>
          <input type="number" min="0.01" step="0.01" required inputMode="decimal" value={form.amount} onChange={set('amount')} />
        </Field>
        <Field label="Payment method">
          <select value={form.payment_method} onChange={set('payment_method')}>
            <option value="Cash">Cash</option>
            <option value="E-payment">E-payment (GCash / Maya)</option>
          </select>
        </Field>
        <Field label={`Reference number${form.payment_method === 'E-payment' ? ' *' : ''}`}>
          <input maxLength={100} required={form.payment_method === 'E-payment'} value={form.reference_number} onChange={set('reference_number')} placeholder={form.payment_method === 'E-payment' ? 'e.g. GC-123456' : 'Optional receipt no.'} />
        </Field>
        <Field label="Notes">
          <input maxLength={500} value={form.notes} onChange={set('notes')} />
        </Field>
      </div>
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save payment'}</button>
    </form>
  );
}

function StatusForm({ order, onDone }) {
  const toast = useToast();
  const [status, setStatus] = useState(order.order_status);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(`/orders/${order.order_id}/status`, { method: 'PATCH', body: { status } });
      toast.success(`Order #${order.order_id} is now ${status}.`);
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="form panel" onSubmit={submit}>
      <h3><RefreshCw size={18} /> Update status</h3>
      <FormError message={error} />
      <div className="inline-form">
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="New order status">
          {/* orders only move forward, so Pending is offered only while the order is still Pending */}
          {STATUSES.filter((s) => s !== 'Pending' || order.order_status === 'Pending').map((s) => <option key={s}>{s}</option>)}
        </select>
        <button type="submit" className="btn btn-secondary" disabled={busy || status === order.order_status}>{busy ? 'Updating…' : 'Update'}</button>
      </div>
      <p className="muted small">Cancelling refunds any payments. Completed and cancelled orders are final.</p>
    </form>
  );
}

function OrderDetail({ orderId, onClose, onChanged }) {
  const { canHandleOrders, isMember, isAdmin } = useAuth();
  const toast = useToast();
  const { data: order, loading, error, reload } = useApi(`/orders/${orderId}`);
  const [confirm, setConfirm] = useState(null); // 'cancel' | 'delete'

  const changed = () => { reload(); onChanged(); };
  const open = order && !['Completed', 'Cancelled'].includes(order.order_status);
  const paid = order ? order.total_amount - order.balance : 0;

  return (
    <Modal title={`Order #${orderId}`} onClose={onClose} wide>
      <Loadable loading={loading && !order} error={error} onRetry={reload}>
        {order && (
          <div className="stack">
            <div className="order-summary">
              <div><span className="muted small">Status</span><Badge>{order.order_status}</Badge></div>
              <div><span className="muted small">Member</span><strong>{order.member_name}</strong></div>
              <div><span className="muted small">Placed</span><strong>{fmtDateTime(order.order_date)}</strong></div>
              <div><span className="muted small">Processed by</span><strong>{order.staff_name || '—'}</strong></div>
            </div>

            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Program</th><th className="num">Unit price</th><th className="num">Qty</th><th className="num">Subtotal</th></tr></thead>
                <tbody>
                  {order.items.map((i) => (
                    <tr key={i.program_detail_id}>
                      <td>{i.program_name}<div className="muted small">{i.duration_weeks * i.quantity} weeks total</div></td>
                      <td className="num">{peso(i.unit_price)}</td>
                      <td className="num">{i.quantity}</td>
                      <td className="num">{peso(i.subtotal)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr><td colSpan={3}>Total</td><td className="num">{peso(order.total_amount)}</td></tr>
                  <tr><td colSpan={3}>Paid</td><td className="num">{peso(paid)}</td></tr>
                  <tr className="balance-row"><td colSpan={3}>Balance</td><td className="num">{peso(order.balance)}</td></tr>
                </tfoot>
              </table>
            </div>

            <div>
              <h3>Payments</h3>
              <Loadable empty={!order.payments.length} emptyText="No payments recorded yet.">
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Date</th><th>Method</th><th>Reference</th><th>Status</th><th className="num">Amount</th></tr></thead>
                    <tbody>
                      {order.payments.map((p) => (
                        <tr key={p.payment_id}>
                          <td>{fmtDateTime(p.payment_date)}{p.notes && <div className="muted small">{p.notes}</div>}</td>
                          <td>{p.payment_method}</td>
                          <td>{p.reference_number || '—'}</td>
                          <td><Badge>{p.payment_status}</Badge></td>
                          <td className="num">{peso(p.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Loadable>
            </div>

            {canHandleOrders && (
              <div className="grid-2 align-start">
                {open ? <PaymentForm key={order.balance} order={order} onDone={changed} /> : <div className="panel muted">This order is {order.order_status.toLowerCase()}; no more payments can be recorded.</div>}
                <StatusForm key={order.order_status} order={order} onDone={changed} />
              </div>
            )}

            <div className="modal-actions">
              {isMember && order.order_status === 'Pending' && (
                <button type="button" className="btn btn-danger-ghost" onClick={() => setConfirm('cancel')}><XCircle size={18} /> Cancel order</button>
              )}
              {isAdmin && ['Pending', 'Cancelled'].includes(order.order_status) && !order.payments.length && (
                <button type="button" className="btn btn-danger-ghost" onClick={() => setConfirm('delete')}><Trash2 size={18} /> Delete order</button>
              )}
            </div>
          </div>
        )}
      </Loadable>
      {confirm === 'cancel' && (
        <ConfirmDialog
          title="Cancel order"
          message={`Cancel order #${orderId}? This cannot be undone.`}
          confirmLabel="Cancel order"
          cancelLabel="Keep order"
          danger
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            await api(`/orders/${orderId}/status`, { method: 'PATCH', body: { status: 'Cancelled' } });
            toast.success(`Order #${orderId} cancelled.`);
            changed();
          }}
        />
      )}
      {confirm === 'delete' && (
        <ConfirmDialog
          title="Delete order"
          message={`Delete order #${orderId} and its items? This cannot be undone.`}
          confirmLabel="Delete"
          danger
          onClose={() => setConfirm(null)}
          onConfirm={async () => {
            await api(`/orders/${orderId}`, { method: 'DELETE' });
            toast.success(`Order #${orderId} deleted.`);
            onChanged();
            onClose();
          }}
        />
      )}
    </Modal>
  );
}

export default function OrdersPage() {
  const { isStaff } = useAuth();
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState(null);
  const params = new URLSearchParams({ ...(status && { status }), ...(search && { q: search }) }).toString();
  const { data, loading, error, reload } = useApi(`/orders${params ? `?${params}` : ''}`);

  return (
    <>
      <PageHeader
        title={isStaff ? 'Orders' : 'My Orders'}
        subtitle={isStaff ? 'Process incoming orders, record payments and update order status.' : 'Track your orders and payments.'}
      />
      <div className="toolbar">
        {isStaff && (
          <form className="search" onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); }}>
            <Search size={18} aria-hidden="true" />
            <input type="search" placeholder="Search member or order #" value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setSearch(''); }} aria-label="Search orders" />
          </form>
        )}
        <div className="segmented" role="group" aria-label="Filter by status">
          {['', ...STATUSES].map((s) => (
            <button key={s || 'all'} type="button" className={status === s ? 'active' : ''} onClick={() => setStatus(s)}>{s || 'All'}</button>
          ))}
        </div>
      </div>
      <section className="card flush">
        <Loadable loading={loading && !data} error={error} onRetry={reload} empty={data && !data.length} emptyText="No orders found.">
          <div className="table-wrap">
            <table className="table table-click">
              <thead>
                <tr>
                  <th>Order</th>
                  {isStaff && <th>Member</th>}
                  <th>Date</th>
                  <th className="num">Items</th>
                  <th className="num">Total</th>
                  <th className="num">Balance</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data?.map((o) => (
                  <tr key={o.order_id} onClick={() => setOpenId(o.order_id)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setOpenId(o.order_id)}>
                    <td><strong>#{o.order_id}</strong></td>
                    {isStaff && <td>{o.member_name}</td>}
                    <td>{fmtDateTime(o.order_date)}</td>
                    <td className="num">{o.item_count}</td>
                    <td className="num">{peso(o.total_amount)}</td>
                    <td className={`num${o.balance > 0 && o.order_status !== 'Cancelled' ? ' text-warn' : ''}`}>{o.order_status === 'Cancelled' ? '—' : peso(o.balance)}</td>
                    <td><Badge>{o.order_status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Loadable>
      </section>
      {openId && <OrderDetail orderId={openId} onClose={() => setOpenId(null)} onChanged={reload} />}
    </>
  );
}
