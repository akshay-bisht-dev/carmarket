'use client';

import Link from 'next/link';
import { useState } from 'react';
import { date, inr, num } from '@/lib/format';
import { Badge, ErrorNote, Loading } from '@/components/ui';
import { DataTable, FilterSelect, PageHead, qp, usePaged } from '@/components/admin/kit';
import { RiskBadge } from '@/components/admin/risk';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminListings() {
  const [status, setStatus] = useState(qp('status'));
  const [type, setType] = useState('');
  const [sellerType, setSellerType] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState(qp('sort'));
  const { data, error, loading, pager } = usePaged<any>('/admin/listings', { status, type, sellerType, q, sort });
  return (
    <div>
      <PageHead title="Listings" sub="Approve used-car listings and moderate inventory">
        <input className="input w-48" placeholder="Search title…" value={q} onChange={(e) => setQ(e.target.value)} />
        <FilterSelect label="Statuses" value={status} onChange={setStatus} options={['PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'INACTIVE', 'SOLD', 'EXPIRED', 'DRAFT']} />
        <FilterSelect label="Types" value={type} onChange={setType} options={['NEW', 'USED']} />
        <FilterSelect label="Sellers" value={sellerType} onChange={setSellerType} options={['DEALER', 'INDIVIDUAL']} />
        <select className="input w-auto" aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="">Default order</option>
          <option value="risk">Highest risk first</option>
          <option value="oldest">Oldest first</option>
          <option value="newest">Newest first</option>
        </select>
      </PageHead>
      <ErrorNote error={error} />
      {loading && !data ? <Loading /> : (
        <DataTable
          rows={data?.items}
          empty="No listings match"
          cols={[
            ['Listing', (l) => <Link className="font-medium text-brand-700" href={`/admin/listings/${l.id}`}>{l.title}</Link>],
            ['Type', (l) => `${l.type} · ${l.sellerType === 'DEALER' ? 'Dealer' : 'Individual'}`],
            ['Price', (l) => inr(l.pricePaise), 'text-right'],
            ['Km', (l) => num(l.kmDriven), 'text-right'],
            ['Status', (l) => <Badge value={l.status} />],
            ['Risk', (l) => <RiskBadge score={l.riskScore} />],
            ['Created', (l) => date(l.createdAt)],
          ]}
        />
      )}
      {pager}
    </div>
  );
}
