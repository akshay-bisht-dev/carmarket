'use client';

import Link from 'next/link';
import { useEffect, type ReactNode } from 'react';
import { Loader2, X } from 'lucide-react';

export const Spinner = ({ className = '' }: { className?: string }) => <Loader2 className={`animate-spin ${className}`} size={18} aria-label="Loading" />;

export function Loading() {
  return (
    <div className="flex justify-center py-12 text-slate-400">
      <Spinner />
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card p-8 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="muted mt-2">{children}</div>}
    </div>
  );
}

export function ErrorNote({ error }: { error: string | null | undefined }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
      {error}
    </p>
  );
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'success' | 'warn' }) {
  const cls = { info: 'border-brand-100 bg-brand-50 text-brand-700', success: 'border-green-200 bg-green-50 text-green-800', warn: 'border-amber-200 bg-amber-50 text-amber-800' }[tone];
  return <div className={`rounded-lg border px-3 py-2 text-sm ${cls}`}>{children}</div>;
}

const BADGE: Record<string, string> = {
  ACTIVE: 'bg-green-100 text-green-800', VERIFIED: 'bg-green-100 text-green-800', APPROVED: 'bg-green-100 text-green-800', PUBLISHED: 'bg-green-100 text-green-800',
  CAPTURED: 'bg-green-100 text-green-800', WON: 'bg-green-100 text-green-800', ACCEPTED: 'bg-green-100 text-green-800', RESOLVED: 'bg-green-100 text-green-800', COMPLETED: 'bg-green-100 text-green-800', PAID: 'bg-green-100 text-green-800',
  PENDING: 'bg-amber-100 text-amber-800', PENDING_APPROVAL: 'bg-amber-100 text-amber-800', PENDING_VERIFICATION: 'bg-amber-100 text-amber-800', NEW: 'bg-sky-100 text-sky-800',
  ASSIGNED: 'bg-sky-100 text-sky-800', OPEN: 'bg-sky-100 text-sky-800', CONTACTED: 'bg-indigo-100 text-indigo-800', FOLLOW_UP: 'bg-indigo-100 text-indigo-800', IN_PROGRESS: 'bg-indigo-100 text-indigo-800',
  DRAFT: 'bg-slate-100 text-slate-700', INACTIVE: 'bg-slate-100 text-slate-700', EXPIRED: 'bg-slate-100 text-slate-700', SOLD: 'bg-slate-200 text-slate-800', CLOSED: 'bg-slate-100 text-slate-700',
  REJECTED: 'bg-red-100 text-red-800', SUSPENDED: 'bg-red-100 text-red-800', FAILED: 'bg-red-100 text-red-800', LOST: 'bg-red-100 text-red-800', DECLINED: 'bg-red-100 text-red-800', REFUNDED: 'bg-purple-100 text-purple-800',
  ESTIMATE: 'bg-amber-100 text-amber-800',
};
export function Badge({ value, children }: { value: string; children?: ReactNode }) {
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${BADGE[value] ?? 'bg-slate-100 text-slate-700'}`}>{children ?? value.replace(/_/g, ' ').toLowerCase()}</span>;
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`} onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="h2">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded p-1 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function Pager({ page, totalPages, onPage }: { page: number; totalPages: number; onPage: (p: number) => void }) {
  if (totalPages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-center gap-3 text-sm">
      <button className="btn-secondary btn btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page} of {totalPages}</span>
      <button className="btn-secondary btn btn-sm" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}

export function Tabs({ tabs, base }: { tabs: Array<{ href: string; label: string }>; base?: string }) {
  return (
    <nav className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200" aria-label={base ?? 'Sections'}>
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} className="whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-sm font-medium text-slate-600 hover:text-brand-700">
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="card p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      {sub && <p className="muted mt-1 text-xs">{sub}</p>}
    </div>
  );
}
