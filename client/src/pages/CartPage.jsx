import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Trash2, ShoppingBag, ArrowLeft } from 'lucide-react';
import { api } from '../lib/api.js';
import { useCart, MAX_QTY } from '../lib/cart.jsx';
import { peso } from '../lib/format.js';
import { useToast } from '../components/Toast.jsx';
import { PageHeader, FormError, Loadable } from '../components/ui.jsx';

// Checkout runs txn_place_order: every item is saved, or none (e.g. a program became unavailable)
export default function CartPage() {
  const cart = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const checkout = async () => {
    setBusy(true);
    setError('');
    try {
      const order = await api('/orders', {
        method: 'POST',
        body: { items: cart.items.map(({ program_id, quantity }) => ({ program_id, quantity })) },
      });
      cart.clear();
      toast.success(`Order #${order.order_id} placed. Please pay ${peso(order.total_amount)} at the front desk.`);
      navigate('/orders');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="My Cart" subtitle="Review your programs before placing the order." />
      <Loadable empty={!cart.items.length} emptyText="Your cart is empty.">
        <div className="grid-cart">
          <section className="card">
            <ul className="cart-list">
              {cart.items.map((i) => (
                <li key={i.program_id} className="cart-item">
                  <div className="cart-info">
                    <strong>{i.program_name}</strong>
                    <span className="muted small">{peso(i.price)} · {i.duration_weeks} weeks each</span>
                  </div>
                  <label className="qty">
                    <span className="sr-only">Quantity for {i.program_name}</span>
                    <input type="number" min="1" max={MAX_QTY} value={i.quantity} onChange={(e) => cart.setQuantity(i.program_id, e.target.value)} />
                  </label>
                  <span className="cart-sub">{peso(i.price * i.quantity)}</span>
                  <button type="button" className="icon-btn danger" onClick={() => cart.remove(i.program_id)} aria-label={`Remove ${i.program_name}`}>
                    <Trash2 size={18} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
          <aside className="card summary-card">
            <h2>Order summary</h2>
            <dl className="details">
              <dt>Items</dt><dd>{cart.count}</dd>
              <dt>Total</dt><dd className="total">{peso(cart.total)}</dd>
            </dl>
            <p className="muted small">Pay at the front desk with cash or e-payment (GCash or Maya). Your order stays Pending until you pay.</p>
            <FormError message={error} />
            <button type="button" className="btn btn-primary btn-block" onClick={checkout} disabled={busy}>
              <ShoppingBag size={18} /> {busy ? 'Placing order…' : 'Place order'}
            </button>
          </aside>
        </div>
      </Loadable>
      <Link to="/catalog" className="link mt"><ArrowLeft size={14} /> Continue browsing</Link>
    </>
  );
}
