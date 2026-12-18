'use client';

import Link from 'next/link';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { date } from '@/lib/format';
import { Empty, Loading } from '@/components/ui';

interface S { id: string; name: string; query: Record<string, unknown>; notify: boolean; createdAt: string; lastNotifiedAt: string | null }

const toUrl = (q: Record<string, unknown>) =>
  `/cars?${new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : String(v)]))}`;

export default function Searches() {
  const { data, loading, reload } = useApi<S[]>('/me/saved-searches');
  return (
    <div>
      <h1 className="h1 mb-4">Saved searches</h1>
      <p className="muted mb-4">We alert you by notification, email or WhatsApp when a new car matches a saved search (if you turned alerts on).</p>
      {loading && <Loading />}
      {data?.length === 0 && <Empty title="No saved searches">Use “Save this search” on the results page.</Empty>}
      <ul className="space-y-3">
        {data?.map((s) => (
          <li key={s.id} className="card flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <Link href={toUrl(s.query)} className="font-semibold hover:text-brand-700">{s.name}</Link>
              <p className="truncate text-xs text-slate-500">{Object.entries(s.query).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join('/') : v}`).join(' · ')}</p>
              <p className="text-xs text-slate-500">Saved {date(s.createdAt)}{s.lastNotifiedAt ? ` · last alert ${date(s.lastNotifiedAt)}` : ''}</p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={s.notify} onChange={async (e) => { await api(`/me/saved-searches/${s.id}`, { method: 'PATCH', body: { notify: e.target.checked } }); reload(); }} /> Alerts
            </label>
            <Link href={toUrl(s.query)} className="btn btn-secondary btn-sm">Run</Link>
            <button className="btn btn-ghost btn-sm text-red-700" onClick={async () => { await api(`/me/saved-searches/${s.id}`, { method: 'DELETE' }); reload(); }}>Delete</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
