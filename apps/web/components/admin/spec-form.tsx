'use client';

import { useState } from 'react';
import { ErrorNote, Field } from '../ui';
import { errorMessage } from '@/lib/api';

/* eslint-disable @typescript-eslint/no-explicit-any */
export type FieldSpec = {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'select' | 'checkbox' | 'textarea' | 'date' | 'datetime' | 'list' | 'json' | 'multiselect';
  options?: Array<{ value: string; label: string }>;
  required?: boolean;
  hint?: string;
  nullable?: boolean; // empty → null instead of omitted
  wide?: boolean;
};

function toForm(spec: FieldSpec[], initial: Record<string, any>) {
  const o: Record<string, any> = {};
  for (const f of spec) {
    const v = initial[f.name];
    if (f.type === 'checkbox') o[f.name] = v ?? false;
    else if (f.type === 'list') o[f.name] = Array.isArray(v) ? v.join('\n') : '';
    else if (f.type === 'multiselect') o[f.name] = Array.isArray(v) ? v : [];
    else if (f.type === 'json') o[f.name] = v ? JSON.stringify(v, null, 2) : '{}';
    else if (f.type === 'date') o[f.name] = v ? String(v).slice(0, 10) : '';
    else if (f.type === 'datetime') o[f.name] = v ? new Date(v).toISOString().slice(0, 16) : '';
    else o[f.name] = v ?? '';
  }
  return o;
}

function toBody(spec: FieldSpec[], form: Record<string, any>) {
  const b: Record<string, any> = {};
  for (const f of spec) {
    const v = form[f.name];
    if (f.type === 'checkbox' || f.type === 'multiselect') b[f.name] = v;
    else if (f.type === 'list') b[f.name] = String(v).split('\n').map((s) => s.trim()).filter(Boolean);
    else if (f.type === 'json') b[f.name] = JSON.parse(v || '{}');
    else if (v === '' || v === null || v === undefined) {
      if (f.nullable) b[f.name] = null;
    } else if (f.type === 'number') b[f.name] = Number(v);
    else if (f.type === 'date' || f.type === 'datetime') b[f.name] = new Date(v).toISOString();
    else b[f.name] = v;
  }
  return b;
}

export function SpecForm({ spec, initial = {}, onSubmit, submitLabel = 'Save' }: { spec: FieldSpec[]; initial?: Record<string, any>; onSubmit: (body: Record<string, any>) => Promise<unknown>; submitLabel?: string }) {
  const [form, setForm] = useState(() => toForm(spec, initial));
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setErr(null);
        setBusy(true);
        try {
          await onSubmit(toBody(spec, form));
        } catch (x) {
          setErr(x instanceof SyntaxError ? `Invalid JSON: ${x.message}` : errorMessage(x));
        } finally {
          setBusy(false);
        }
      }}
    >
      {spec.map((f) => {
        const v = form[f.name];
        const set = (val: any) => setForm({ ...form, [f.name]: val });
        const wide = f.wide || f.type === 'textarea' || f.type === 'json' || f.type === 'list' || f.type === 'multiselect';
        let input;
        if (f.type === 'checkbox') input = <input type="checkbox" checked={v} onChange={(e) => set(e.target.checked)} />;
        else if (f.type === 'select')
          input = (
            <select className="input" value={v} onChange={(e) => set(e.target.value)} required={f.required}>
              <option value="">—</option>
              {f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          );
        else if (f.type === 'multiselect')
          input = (
            <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
              {f.options?.map((o) => {
                const on = v.includes(o.value);
                return <button type="button" key={o.value} className={`chip ${on ? 'chip-on' : ''}`} onClick={() => set(on ? v.filter((x: string) => x !== o.value) : [...v, o.value])}>{o.label}</button>;
              })}
            </div>
          );
        else if (f.type === 'textarea' || f.type === 'json' || f.type === 'list')
          input = <textarea className={`input ${f.type === 'json' ? 'font-mono text-xs' : ''}`} rows={f.type === 'textarea' ? 8 : 5} value={v} onChange={(e) => set(e.target.value)} required={f.required} />;
        else
          input = (
            <input
              className="input"
              type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'datetime' ? 'datetime-local' : 'text'}
              step={f.type === 'number' ? 'any' : undefined}
              value={v}
              onChange={(e) => set(e.target.value)}
              required={f.required}
            />
          );
        return (
          <div key={f.name} className={wide ? 'sm:col-span-2' : ''}>
            {f.type === 'checkbox' ? (
              <label className="flex items-center gap-2 pt-6 text-sm">{input} {f.label}</label>
            ) : (
              <Field label={f.label} hint={f.hint ?? (f.type === 'list' ? 'One per line' : undefined)}>{input}</Field>
            )}
          </div>
        );
      })}
      <div className="sm:col-span-2">
        <ErrorNote error={err} />
        <button className="btn btn-primary mt-2" disabled={busy}>{submitLabel}</button>
      </div>
    </form>
  );
}

export const opts = (values: readonly string[]) => values.map((v) => ({ value: v, label: v.replace(/_/g, ' ').toLowerCase() }));
