import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, AlertCircle, Inbox, Loader2 } from 'lucide-react';

const openModals = []; // only the top-most dialog reacts to Escape

export function Modal({ title, onClose, children, footer, wide = false }) {
  const titleId = useId();
  useEffect(() => {
    const token = {};
    openModals.push(token);
    const onKey = (e) => e.key === 'Escape' && openModals.at(-1) === token && onClose();
    document.addEventListener('keydown', onKey);
    document.body.classList.add('no-scroll');
    return () => {
      openModals.splice(openModals.indexOf(token), 1);
      document.removeEventListener('keydown', onKey);
      if (!openModals.length) document.body.classList.remove('no-scroll');
    };
  }, [onClose]);

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? ' modal-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="modal-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close dialog">
            <X size={20} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-footer">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

/** Confirmation dialog. onConfirm may be async; errors are shown inside the dialog. */
export function ConfirmDialog({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setBusy(true);
    setError('');
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>{cancelLabel}</button>
          <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={run} disabled={busy}>
            {busy ? 'Please wait…' : confirmLabel}
          </button>
        </>
      }
    >
      <FormError message={error} />
      <p className="confirm-text">{message}</p>
    </Modal>
  );
}

export function Field({ label, hint, children, full = false }) {
  return (
    <label className={`field${full ? ' field-full' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function FormError({ message }) {
  if (!message) return null;
  return (
    <div className="alert alert-error" role="alert">
      <AlertCircle size={18} />
      <span>{message}</span>
    </div>
  );
}

const BADGE_TONES = {
  Pending: 'amber', Processing: 'blue', Completed: 'green', Cancelled: 'gray',
  Active: 'green', Delinquent: 'red', Inactive: 'gray',
  Available: 'green', Unavailable: 'gray',
  Paid: 'green', Refunded: 'red',
  // roles and tiers are not states, so they never take a plate colour
  Admin: 'dark', Manager: 'gray', Cashier: 'gray', Trainer: 'gray',
  Regular: 'gray', Premium: 'gray', Student: 'gray',
};
export function Badge({ children }) {
  return <span className={`badge badge-${BADGE_TONES[children] || 'gray'}`}>{children}</span>;
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

/** tone is the plate colour: ink (neutral), yellow (pending), blue (in progress), green (paid / good), red (owed). */
export function StatCard({ label, value, hint, icon: Icon, tone = 'ink' }) {
  return (
    <div className={`stat-card stat-${tone}`}>
      {Icon && <span className="stat-disc" aria-hidden="true"><Icon size={22} /></span>}
      <div className="stat-body">
        <span className="stat-label">{label}</span>
        <div className="stat-value">{value}</div>
        {hint && <div className="stat-hint">{hint}</div>}
      </div>
    </div>
  );
}

/** Renders loading / error / empty states around a block of content. */
export function Loadable({ loading, error, empty, emptyText = 'Nothing here yet.', onRetry, children }) {
  if (loading) return <div className="state"><Loader2 className="spin" size={22} /> Loading…</div>;
  if (error) {
    return (
      <div className="state state-error">
        <AlertCircle size={22} /> {error}
        {onRetry && <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}>Try again</button>}
      </div>
    );
  }
  if (empty) return <div className="state"><Inbox size={22} /> {emptyText}</div>;
  return children;
}
