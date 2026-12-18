'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { inr, date } from '@/lib/format';
import { Badge, Empty, ErrorNote, Loading } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function MyListings() {
  const { data, loading, reload } = useApi<any[]>('/me/listings');
  const [err, setErr] = useState<string | null>(null);
  const status = async (id: string, s: string) => {
    try {
      await api(`/me/listings/${id}/status`, { method: 'POST', body: { status: s } });
      reload();
    } catch (e) {
      setErr(errorMessage(e));
    }
  };
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="h1">My listings</h1>
        <Link href="/sell" className="btn btn-primary">Sell a car</Link>
      </div>
      <ErrorNote error={err} />
      {loading && <Loading />}
      {data?.length === 0 && <Empty title="You have not listed a car yet"><Link href="/sell" className="text-brand-700">List your car for free</Link></Empty>}
      <ul className="space-y-3">
        {data?.map((l) => (
          <li key={l.id} className="card flex flex-wrap items-center gap-4 p-4">
            {l.photos?.[0] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={l.photos[0].url} alt="" className="h-16 w-24 rounded object-cover" />
            ) : (
              <div className="h-16 w-24 rounded bg-slate-100" />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{l.title}</p>
              <p className="text-sm text-slate-600">{inr(l.pricePaise)} · {l.viewCount ?? 0} views · updated {date(l.updatedAt)}</p>
              {l.status === 'REJECTED' && l.rejectionReason && <p className="text-xs text-red-700">Rejected: {l.rejectionReason}</p>}
            </div>
            <Badge value={l.status} />
            <div className="flex gap-2">
              <Link href={`/account/listings/${l.id}`} className="btn btn-secondary btn-sm">Edit</Link>
              {l.status === 'ACTIVE' && <Link href={`/cars/${l.slug}`} className="btn btn-ghost btn-sm">View</Link>}
              {['ACTIVE', 'INACTIVE'].includes(l.status) && <button className="btn btn-ghost btn-sm" onClick={() => status(l.id, 'SOLD')}>Mark sold</button>}
              {l.status === 'ACTIVE' && <button className="btn btn-ghost btn-sm" onClick={() => status(l.id, 'INACTIVE')}>Pause</button>}
              {l.status === 'PENDING_APPROVAL' && <button className="btn btn-ghost btn-sm" onClick={() => status(l.id, 'DRAFT')}>Withdraw</button>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
