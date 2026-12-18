export const inr = (paise: number | null | undefined, opts: { compact?: boolean } = {}) => {
  if (paise === null || paise === undefined) return '—';
  const r = paise / 100;
  if (opts.compact) {
    if (r >= 1e7) return `₹${(r / 1e7).toFixed(2).replace(/\.?0+$/, '')} Cr`;
    if (r >= 1e5) return `₹${(r / 1e5).toFixed(2).replace(/\.?0+$/, '')} Lakh`;
  }
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(r);
};
export const num = (n: number | null | undefined) => (n === null || n === undefined ? '—' : new Intl.NumberFormat('en-IN').format(n));
export const km = (n: number) => `${num(n)} km`;
export const date = (d: string | Date | null | undefined) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const dateTime = (d: string | Date | null | undefined) =>
  d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
export const titleCase = (s: string) => s.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
export const ownerLabel = (n: number) => (n === 0 ? 'New' : n === 1 ? '1st owner' : n === 2 ? '2nd owner' : `${n}th owner`);
export function timeLeft(to: string | Date) {
  const ms = new Date(to).getTime() - Date.now();
  if (ms <= 0) return 'overdue';
  const m = Math.round(ms / 60000);
  return m < 60 ? `${m} min left` : `${Math.round(m / 60)} h left`;
}

/** Monthly EMI for a principal (any currency unit), annual rate in %, tenure in months. */
export function emiCalc(principal: number, ratePct: number, months: number) {
  const r = ratePct / 1200;
  return r === 0 ? principal / months : (principal * r * (1 + r) ** months) / ((1 + r) ** months - 1);
}
