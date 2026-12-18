'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useDealer } from '@/components/dealer-context';
import { useDealerApi } from '@/lib/hooks';
import { inr, num, date } from '@/lib/format';
import { Badge, Empty, Loading, Pager } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function Inventory() {
  const { dealerId } = useDealer();
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const qs = new URLSearchParams({ page: String(page), pageSize: '25', ...(status && { status }), ...(type && { type }), ...(q && { q }) });
  const { data, loading } = useDealerApi<any>(`/dealer/inventory?${qs}`, dealerId);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="h1">Inventory</h1>
        <div className="flex gap-2">
          <Link href="/dealer/inventory/import" className="btn btn-secondary">Bulk import</Link>
          <Link href="/dealer/inventory/new" className="btn btn-primary">Add vehicle</Link>
        </div>
      </div>
      <div className="mb-4 flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Search title or stock ref" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select className="input w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {['DRAFT', 'PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'SOLD', 'INACTIVE', 'EXPIRED'].map((s) => <option key={s} value={s}>{s.replace('_', ' ').toLowerCase()}</option>)}
        </select>
        <select className="input w-auto" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
          <option value="">New & used</option>
          <option value="NEW">New</option>
          <option value="USED">Used</option>
        </select>
      </div>
      {loading && <Loading />}
      {data?.items.length === 0 && <Empty title="No vehicles match">Add a vehicle or import a CSV/Excel file.</Empty>}
      {data?.items.length > 0 && (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>Vehicle</th><th>Stock ref</th><th className="text-right">Price</th><th>Stock</th><th>Status</th><th className="text-right">Views</th><th>Updated</th></tr></thead>
            <tbody>
              {data.items.map((l: any) => (
                <tr key={l.id}>
                  <td>
                    <Link href={`/dealer/inventory/${l.id}`} className="font-medium hover:text-brand-700">{l.title}</Link>
                    <span className="block text-xs text-slate-500">{l.type.toLowerCase()}{l.type === 'USED' ? ` · ${num(l.kmDriven)} km` : ''}{l.featuredUntil && new Date(l.featuredUntil) > new Date() ? ' · featured' : ''}</span>
                  </td>
                  <td className="text-xs">{l.externalRef ?? '—'}</td>
                  <td className="text-right">{inr(l.pricePaise)}</td>
                  <td className="text-xs">{l.availability.replace('_', ' ').toLowerCase()} ({l.stockCount})</td>
                  <td><Badge value={l.status} /></td>
                  <td className="text-right">{num(l.viewCount)}</td>
                  <td className="text-xs">{date(l.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pager page={page} totalPages={data.totalPages} onPage={setPage} />}
    </div>
  );
}
