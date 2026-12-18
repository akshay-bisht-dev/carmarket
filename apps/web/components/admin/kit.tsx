'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { Empty, ErrorNote, Loading, Modal, Pager } from '../ui';
import { SpecForm, type FieldSpec } from './spec-form';

export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        {sub && <p className="muted mt-1 text-sm">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export type Col<T> = [header: string, cell: (row: T) => ReactNode, className?: string];

export function DataTable<T extends { id?: string }>({ cols, rows, empty = 'Nothing here', rowKey }: { cols: Col<T>[]; rows: T[] | undefined | null; empty?: string; rowKey?: (r: T, i: number) => string }) {
  if (!rows?.length) return <Empty title={empty} />;
  return (
    <div className="card overflow-x-auto">
      <table className="table">
        <thead>
          <tr>{cols.map(([h, , c]) => <th key={h} className={c}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={rowKey ? rowKey(r, i) : (r.id ?? String(i))}>{cols.map(([h, f, c]) => <td key={h} className={c}>{f(r)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Paged list from an endpoint returning {items,total,page,totalPages}. */
export function usePaged<T = any>(base: string, filters: Record<string, string>) {
  const [page, setPage] = useState(1);
  const qs = new URLSearchParams({ ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)), page: String(page) });
  const r = useApi<{ items: T[]; total: number; page: number; totalPages: number }>(`${base}?${qs}`);
  return { ...r, page, setPage, pager: r.data ? <Pager page={r.data.page} totalPages={r.data.totalPages} onPage={setPage} /> : null };
}

export function FilterSelect({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: readonly string[]; label: string }) {
  return (
    <select className="input w-auto" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">All {label.toLowerCase()}</option>
      {options.map((o) => <option key={o} value={o}>{o.replace(/_/g, ' ').toLowerCase()}</option>)}
    </select>
  );
}

/** Button that asks for a written reason (min 5 chars) and posts it. */
export function ReasonButton({ label, title, path, method = 'POST', field = 'reason', extra = {}, onDone, className = 'btn btn-secondary', hint }: {
  label: string; title?: string; path: string; method?: string; field?: string; extra?: Record<string, unknown>; onDone?: () => void; className?: string; hint?: string;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const { busy, error, run } = useAction();
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={title ?? label}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run(() => api(path, { method, body: { ...extra, [field]: text } }));
            if (ok !== undefined) {
              setOpen(false);
              setText('');
              onDone?.();
            }
          }}
        >
          {hint && <p className="muted mb-2 text-sm">{hint}</p>}
          <textarea className="input" rows={4} minLength={5} required value={text} onChange={(e) => setText(e.target.value)} placeholder="Reason (visible in the audit log)" />
          <ErrorNote error={error} />
          <button className="btn btn-primary mt-3" disabled={busy}>Confirm</button>
        </form>
      </Modal>
    </>
  );
}

/** Button that posts without a body after a confirm(). */
export function ActButton({ label, path, method = 'POST', body, confirmText, onDone, className = 'btn btn-secondary' }: { label: string; path: string; method?: string; body?: unknown; confirmText?: string; onDone?: () => void; className?: string }) {
  const { busy, error, run } = useAction();
  return (
    <span className="inline-flex flex-col">
      <button
        type="button"
        className={className}
        disabled={busy}
        onClick={async () => {
          if (confirmText && !window.confirm(confirmText)) return;
          const ok = await run(() => api(path, { method, body }));
          if (ok !== undefined) onDone?.();
        }}
      >
        {label}
      </button>
      {error && <span className="mt-1 text-xs text-red-600">{error}</span>}
    </span>
  );
}

/** List + create + edit for a simple resource managed by a SpecForm. */
export function CrudSection<T extends { id: string }>({ title, listPath, createPath, updatePath, spec, cols, toInitial = (r: any) => r, toBody = (b) => b, createSpec, extraActions, empty, rows, onChanged, addLabel = 'Add' }: {
  title: string; listPath: string | null; createPath?: string; updatePath?: (r: T) => string; spec: FieldSpec[]; createSpec?: FieldSpec[]; cols: Col<T>[];
  toInitial?: (r: T) => Record<string, any>; toBody?: (b: Record<string, any>, editing: T | null) => Record<string, any>; extraActions?: (r: T, reload: () => void) => ReactNode; empty?: string;
  /** Supply rows from a parent instead of fetching listPath; onChanged then replaces reload. */
  rows?: T[]; onChanged?: () => void; addLabel?: string;
}) {
  const fetched = useApi<T[]>(rows ? null : listPath);
  const data = rows ?? fetched.data;
  const { error, loading } = fetched;
  const reload = onChanged ?? fetched.reload;
  const [editing, setEditing] = useState<T | 'new' | null>(null);
  const actionCol: Col<T>[] = updatePath || extraActions
    ? [['', (r) => (
        <div className="flex justify-end gap-2">
          {extraActions?.(r, reload)}
          {updatePath && <button className="btn btn-ghost" onClick={() => setEditing(r)}>Edit</button>}
        </div>
      ), 'text-right']]
    : [];
  return (
    <section className="mb-8">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">{title}</h2>
        {createPath && <button className="btn btn-primary" onClick={() => setEditing('new')}>{addLabel}</button>}
      </div>
      <ErrorNote error={error} />
      {loading && !data ? <Loading /> : <DataTable cols={[...cols, ...actionCol]} rows={data} empty={empty} />}
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? `Add — ${title}` : `Edit — ${title}`} wide>
        {editing !== null && (
          <SpecForm
            key={editing === 'new' ? 'new' : editing.id}
            spec={editing === 'new' ? (createSpec ?? spec) : spec}
            initial={editing === 'new' ? {} : toInitial(editing)}
            onSubmit={async (b) => {
              const body = toBody(b, editing === 'new' ? null : editing);
              if (editing === 'new') await api(createPath!, { method: 'POST', body });
              else await api(updatePath!(editing), { method: 'PATCH', body });
              setEditing(null);
              reload();
            }}
          />
        )}
      </Modal>
    </section>
  );
}

export const rupees = (paise: number | null | undefined) => (paise === null || paise === undefined ? '' : paise / 100);

/** Initial filter value from the URL (admin pages render client-side only, after auth). */
export const qp = (name: string) => (typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get(name) ?? '');

/** Opens a short-lived signed URL for a private document. */
export function DocLink({ id, label = 'View' }: { id: string; label?: string }) {
  const { busy, error, run } = useAction();
  return (
    <button
      type="button"
      className="text-brand-700 underline disabled:opacity-50"
      disabled={busy}
      title={error ?? undefined}
      onClick={async () => {
        const r = await run(() => api<{ url: string }>(`/admin/documents/${id}/url`));
        if (r?.url) window.open(r.url, '_blank', 'noopener');
      }}
    >
      {label}
    </button>
  );
}
