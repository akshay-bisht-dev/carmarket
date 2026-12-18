'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useDealer } from '@/components/dealer-context';
import { useDealerApi } from '@/lib/hooks';
import { dateTime, timeLeft } from '@/lib/format';
import { Badge, Empty, Loading, Pager } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
const STATUSES = ['ASSIGNED', 'ACCEPTED', 'CONTACTED', 'FOLLOW_UP', 'WON', 'LOST', 'CLOSED'];

export default function Leads() {
  const { dealerId } = useDealer();
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  useEffect(() => setStatus(new URLSearchParams(location.search).get('status') ?? ''), []);
  const qs = new URLSearchParams({ page: String(page), ...(status && { status }), ...(type && { type }), ...(q && { q }) });
  const { data, loading } = useDealerApi<any>(`/dealer/leads?${qs}`, dealerId);
  const summary = useDealerApi<any>('/dealer/leads/summary', dealerId);
  return (
    <div>
      <h1 className="h1 mb-4">Leads</h1>
      <div className="mb-4 flex flex-wrap gap-1.5">
        <button className={`chip ${!status ? 'chip-on' : ''}`} onClick={() => { setStatus(''); setPage(1); }}>All</button>
        {STATUSES.map((s) => (
          <button key={s} className={`chip ${status === s ? 'chip-on' : ''}`} onClick={() => { setStatus(s); setPage(1); }}>
            {s.replace('_', ' ').toLowerCase()} {summary.data?.byStatus?.[s] ? <span className="text-slate-400">{summary.data.byStatus[s]}</span> : null}
          </button>
        ))}
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Search name or phone" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select className="input w-auto" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">All types</option>
          {['ENQUIRY', 'BEST_OFFER', 'TEST_DRIVE', 'CALLBACK'].map((t) => <option key={t} value={t}>{t.replace('_', ' ').toLowerCase()}</option>)}
        </select>
      </div>
      {loading && <Loading />}
      {data?.items.length === 0 && <Empty title="No leads here yet" />}
      <ul className="space-y-2">
        {data?.items.map((l: any) => (
          <li key={l.id}>
            <Link href={`/dealer/leads/${l.id}`} className="card flex flex-wrap items-center gap-3 p-4 hover:border-brand-500">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{l.name} <span className="font-normal text-slate-500">{l.phone}</span></p>
                <p className="truncate text-sm text-slate-600">{l.type.replace('_', ' ').toLowerCase()} · {l.listing?.title ?? `${l.model?.brand?.name ?? ''} ${l.model?.name ?? ''}`} · {dateTime(l.createdAt)}</p>
                {l.nextFollowUp && <p className="text-xs text-indigo-700">Follow-up {dateTime(l.nextFollowUp.dueAt)}: {l.nextFollowUp.note}</p>}
              </div>
              {l.assignment?.status === 'ACTIVE' && <span className="text-xs font-semibold text-amber-700">Respond: {timeLeft(l.assignment.respondBy)}</span>}
              <Badge value={l.status} />
            </Link>
          </li>
        ))}
      </ul>
      {data && <Pager page={page} totalPages={data.totalPages} onPage={setPage} />}
    </div>
  );
}
