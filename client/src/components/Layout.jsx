import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, UserRound, LineChart, Dumbbell, ShoppingCart, ReceiptText, Boxes,
  Users, ShieldCheck, FileBarChart, History, LogOut, Menu, X,
} from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { useCart } from '../lib/cart.jsx';

export function Logo() {
  return (
    <div className="logo">
      {/* a loaded bar seen side-on, one plate per status colour */}
      <svg className="logo-mark" viewBox="0 0 34 34" aria-hidden="true">
        <rect x="1" y="15.5" width="32" height="3" rx="1.5" fill="#8a9099" />
        <rect x="5" y="3" width="5.5" height="28" rx="2" fill="#d7262e" />
        <rect x="11.5" y="6" width="5" height="22" rx="2" fill="#1f5fbf" />
        <rect x="17.5" y="9" width="4.5" height="16" rx="1.5" fill="#f2c200" />
        <rect x="23" y="11.5" width="4" height="11" rx="1.5" fill="#1c8c45" />
      </svg>
      <span className="logo-text">Beefit<span>Gym</span></span>
    </div>
  );
}

function navFor({ isMember, isAdmin, canViewReports }, cartCount) {
  if (isMember) {
    return [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/progress', label: 'My Progress', icon: LineChart },
      { to: '/catalog', label: 'Programs', icon: Dumbbell },
      { to: '/cart', label: 'My Cart', icon: ShoppingCart, badge: cartCount || null },
      { to: '/orders', label: 'My Orders', icon: ReceiptText },
      { to: '/profile', label: 'My Profile', icon: UserRound },
    ];
  }
  return [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/orders', label: 'Orders', icon: ReceiptText },
    { to: '/programs', label: 'Programs', icon: Boxes },
    { to: '/members', label: 'Members', icon: Users },
    ...(isAdmin ? [{ to: '/staff', label: 'Staff Accounts', icon: ShieldCheck }] : []),
    ...(canViewReports ? [{ to: '/reports', label: 'Reports', icon: FileBarChart }] : []),
    ...(isAdmin ? [{ to: '/audit', label: 'Audit Log', icon: History }] : []),
  ];
}

export default function Layout() {
  const auth = useAuth();
  const { count } = useCart();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);

  const items = navFor(auth, count);
  const initials = auth.user.name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();

  return (
    <div className="app-shell">
      <aside className={`sidebar${open ? ' sidebar-open' : ''}`} aria-label="Main navigation">
        <div className="sidebar-head">
          <Logo />
          <button type="button" className="icon-btn sidebar-close" onClick={() => setOpen(false)} aria-label="Close menu">
            <X size={20} />
          </button>
        </div>
        <nav className="nav">
          {items.map(({ to, label, icon: Icon, end, badge }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              <Icon size={18} aria-hidden="true" />
              <span>{label}</span>
              {badge ? <span className="nav-badge">{badge}</span> : null}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="user-chip">
            <span className="avatar" aria-hidden="true">{initials}</span>
            <div className="user-meta">
              <strong>{auth.user.name}</strong>
              <span>{auth.user.role}</span>
            </div>
          </div>
          <button type="button" className="nav-link logout" onClick={auth.logout}>
            <LogOut size={18} aria-hidden="true" /> <span>Log out</span>
          </button>
        </div>
      </aside>
      {open && <div className="sidebar-scrim" onClick={() => setOpen(false)} aria-hidden="true" />}

      <div className="main">
        <header className="topbar">
          <button type="button" className="icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu size={22} />
          </button>
          <Logo />
        </header>
        <main className="content" id="main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
