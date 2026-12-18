'use client';

import Link from 'next/link';
import { useState } from 'react';
import { date, num } from '@/lib/format';
import { Badge, ErrorNote, Loading } from '@/components/ui';
import { DataTable, FilterSelect, PageHead, qp, usePaged } from '@/components/admin/kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminDealers() {
  const [status, setStatus] = useState(qp('status'));
  const [q, setQ] = useState('');
  const { data, error, loading, pager } = usePaged<any>('/admin/dealers', { status, q });
  return (
    <div>
      <PageHead title="Dealers" sub="Verify dealerships before they can publish listings or receive leads">
        <input className="input w-56" placeholder="Search name, GSTIN…" value={q} onChange={(e) => setQ(e.target.value)} />
        <FilterSelect label="Statuses" value={status} onChange={setStatus} options={['PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED']} />
      </PageHead>
      <ErrorNote error={error} />
      {loading && !data ? <Loading /> : (
        <DataTable
          rows={data?.items}
          empty="No dealers match"
          cols={[
            ['Dealer', (d) => <Link className="font-medium text-brand-700" href={`/admin/dealers/${d.id}`}>{d.displayName}</Link>],
            ['GSTIN', (d) => <span className="font-mono text-xs">{d.gstin ?? '—'}</span>],
            ['State', (d) => d.stateCode],
            ['Status', (d) => <Badge value={d.status} />],
            ['Docs', (d) => num(d._count?.documents), 'text-right'],
            ['Listings', (d) => num(d._count?.listings), 'text-right'],
            ['Score', (d) => num(d.performance?.score), 'text-right'],
            ['Joined', (d) => date(d.createdAt)],
          ]}
        />
      )}
      {pager}
    </div>
  );
}
