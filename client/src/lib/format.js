const pesoFormat = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
export const peso = (n) => pesoFormat.format(Number(n) || 0);

// API dates are 'YYYY-MM-DD' or 'YYYY-MM-DD HH:MM:SS' strings in local time
const toDate = (s) => new Date(s.length <= 10 ? `${s}T00:00:00` : s.replace(' ', 'T'));
export const fmtDate = (s) => (s ? toDate(s).toLocaleDateString('en-PH', { year: 'numeric', month: 'short', day: 'numeric' }) : '—');
export const fmtShortDate = (s) => (s ? toDate(s).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) : '');
export const fmtDateTime = (s) =>
  s ? toDate(s).toLocaleString('en-PH', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';

export const todayISO = () => new Date().toLocaleDateString('en-CA');
export const daysAgoISO = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString('en-CA');
};
export const monthStartISO = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString('en-CA');
};

export const kg = (n) => (n == null ? '—' : `${Number(n).toFixed(1)} kg`);
export const signedKg = (n) => (n == null ? '—' : `${n > 0 ? '+' : ''}${Number(n).toFixed(1)} kg`);
