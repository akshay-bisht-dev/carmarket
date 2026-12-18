'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useApi } from '@/lib/hooks';
import { dateTime, num, titleCase } from '@/lib/format';
import { Badge, ErrorNote, Loading } from '@/components/ui';
import { DataTable, FilterSelect, PageHead, qp, usePaged } from '@/components/admin/kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
const STATUSES = ['NEW', 'UNASSIGNED', 'ASSIGNED', 'ACCEPTED', 'CONTACTED', 'FOLLOW_UP', 'WON', 'LOST', 'CLOSED'];
const TYPES = ['ENQUIRY', 'BEST_OFFER', 'TEST_DRIVE', 'CALLBACK', 'FINANCE', 'INSURANCE'];

export default function AdminLeads() {
  const [status, setStatus] = useState(qp('status'));
  const [type, setType] = useState('');
  const [tab, setTab] = useState<'leads' | 'performance'>(qp('tab') === 'performance' ? 'performance' : 'leads');
  const { data, error, loading, pager } = usePaged<any>('/admin/leads', { status, type });
  return (
    <div>
      <PageHead title="Leads" sub="Every lead has at most one active dealer assignment. Override routing here when needed.">
        <div className="flex rounded-lg border border-slate-200 p-0.5">
          {(['leads', 'performance'] as const).map((t) => <button key={t} className={`rounded-md px-3 py-1.5 text-sm ${tab === t ? 'bg-brand-50 font-semibold text-brand-700' : 'text-slate-600'}`} onClick={() => setTab(t)}>{t === 'leads' ? 'All leads' : 'Dealer performance'}</button>)}
        </div>
        {tab === 'leads' && <>
          <FilterSelect label="Statuses" value={status} onChange={setStatus} options={STATUSES} />
          <FilterSelect label="Types" value={type} onChange={setType} options={TYPES} />
        </>}
      </PageHead>
      {tab === 'performance' ? <Performance /> : (
        <>
          <ErrorNote error={error} />
          {loading && !data ? <Loading /> : (
            <DataTable
              rows={data?.items}
              empty="No leads match"
              cols={[
                ['Customer', (l) => <Link className="font-medium text-brand-700" href={`/admin/leads/${l.id}`}>{l.name}</Link>],
                ['Type', (l) => titleCase(l.type)],
                ['Vehicle', (l) => l.listing?.title ?? l.model?.name ?? '—'],
                ['City', (l) => l.city?.name ?? '—'],
                ['Dealer', (l) => l.currentDealer?.displayName ?? <span className="muted">Unassigned</span>],
                ['Status', (l) => <Badge value={l.status} />],
                ['Created', (l) => dateTime(l.createdAt)],
              ]}
            />
          )}
          {pager}
        </>
      )}
    </div>
  );
}

function Performance() {
  const { data, error, loading } = useApi<any[]>('/admin/dealer-performance');
  if (loading && !data) return <Loading />;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');
  return (
    <>
      <ErrorNote error={error} />
      <DataTable
        rows={data?.map((p) => ({ ...p, id: p.dealerId }))}
        cols={[
          ['Dealer', (p) => <Link className="text-brand-700" href={`/admin/dealers/${p.dealerId}`}>{p.dealer?.displayName}</Link>],
          ['Status', (p) => <Badge value={p.dealer?.status} />],
          ['Assigned', (p) => num(p.leadsAssigned), 'text-right'],
          ['Acceptance', (p) => pct(p.leadsAccepted, p.leadsAssigned), 'text-right'],
          ['Expired', (p) => num(p.leadsExpired), 'text-right'],
          ['Won', (p) => num(p.leadsWon), 'text-right'],
          ['Avg response', (p) => (p.avgResponseSeconds ? `${Math.round(p.avgResponseSeconds / 60)} min` : '—'), 'text-right'],
          ['Score', (p) => <strong>{num(p.score)}</strong>, 'text-right'],
        ]}
      />
    </>
  );
}
