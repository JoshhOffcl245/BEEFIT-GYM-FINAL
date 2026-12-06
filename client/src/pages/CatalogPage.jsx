import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, ShoppingCart, CalendarClock, Check } from 'lucide-react';
import { useApi } from '../lib/api.js';
import { useCart } from '../lib/cart.jsx';
import { peso } from '../lib/format.js';
import { useToast } from '../components/Toast.jsx';
import { PageHeader, Badge, Loadable } from '../components/ui.jsx';

// FR 4: services catalog with descriptions and prices
export default function CatalogPage() {
  const { data, loading, error, reload } = useApi('/programs');
  const cart = useCart();
  const toast = useToast();
  const [q, setQ] = useState('');

  const programs = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data || [])
      .filter((p) => !term || p.program_name.toLowerCase().includes(term) || (p.description || '').toLowerCase().includes(term))
      .sort((a, b) => (a.availability === b.availability ? a.price - b.price : a.availability === 'Available' ? -1 : 1));
  }, [data, q]);

  const inCart = (id) => cart.items.find((i) => i.program_id === id)?.quantity || 0;

  return (
    <>
      <PageHeader
        title="Programs & Services"
        subtitle="Choose a program, add it to your cart, and pay at the front desk."
        actions={<Link to="/cart" className="btn btn-secondary"><ShoppingCart size={18} /> Cart ({cart.count})</Link>}
      />
      <div className="toolbar">
        <label className="search">
          <Search size={18} aria-hidden="true" />
          <input type="search" placeholder="Search programs" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search programs" />
        </label>
      </div>
      <Loadable loading={loading && !data} error={error} onRetry={reload} empty={!programs.length} emptyText="No programs match your search.">
        <div className="program-grid">
          {programs.map((p) => {
            const available = p.availability === 'Available';
            const qty = inCart(p.program_id);
            return (
              <article key={p.program_id} className={`program-card${available ? '' : ' is-unavailable'}`}>
                <div className="program-card-top">
                  <h2>{p.program_name}</h2>
                  {!available && <Badge>Unavailable</Badge>}
                </div>
                <p className="program-desc">{p.description || 'No description provided.'}</p>
                <div className="program-meta">
                  <span><CalendarClock size={16} /> {p.duration_weeks} week{p.duration_weeks > 1 ? 's' : ''}</span>
                </div>
                <div className="program-foot">
                  <span className="price">{peso(p.price)}</span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={!available}
                    onClick={() => { cart.add(p); toast.success(`${p.program_name} added to your cart.`); }}
                  >
                    {qty ? <><Check size={16} /> In cart ({qty})</> : <><ShoppingCart size={16} /> Add to cart</>}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </Loadable>
    </>
  );
}
