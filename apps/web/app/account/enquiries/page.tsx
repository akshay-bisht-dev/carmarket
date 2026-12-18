'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { dateTime } from '@/lib/format';
import { Badge, Empty, ErrorNote, Loading, Pager } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function Enquiries() {
  const [page, setPage] = useState(1);
  const mine = useApi<any>(`/leads/mine?page=${page}`);
  const received = useApi<any>('/leads/received');
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="space-y-8">
      <section>
        <h1 className="h1 mb-4">My enquiries</h1>
        {mine.loading && <Loading />}
        {mine.data?.items.length === 0 && <Empty title="No enquiries yet"><Link href="/cars" className="text-brand-700">Find a car</Link> and contact the seller.</Empty>}
        <ul className="space-y-3">
          {mine.data?.items.map((l: any) => (
            <li key={l.id} className="card flex flex-wrap items-start justify-between gap-3 p-4">
              <div>
                <p className="font-semibold">
                  {l.listing ? <Link href={`/cars/${l.listing.slug}`} className="hover:text-brand-700">{l.listing.title}</Link> : `${l.model?.brand?.name ?? ''} ${l.model?.name ?? ''}`}
                </p>
                <p className="text-sm text-slate-600">{l.type.replace('_', ' ').toLowerCase()} · {dateTime(l.createdAt)}</p>
                {l.message && <p className="mt-1 text-sm">“{l.message}”</p>}
                {l.currentDealer && (
                  <p className="mt-1 text-sm">Handled by <Link href={`/dealers/${l.currentDealer.slug}`} className="text-brand-700">{l.currentDealer.displayName}</Link>{l.currentDealer.phone && <> · <a href={`tel:${l.currentDealer.phone}`} className="text-brand-700">{l.currentDealer.phone}</a></>}</p>
                )}
              </div>
              <Badge value={l.status} />
            </li>
          ))}
        </ul>
        {mine.data && <Pager page={page} totalPages={mine.data.totalPages} onPage={setPage} />}
      </section>

      {received.data?.items.length > 0 && (
        <section>
          <h2 className="h2 mb-3 text-xl">Buyers interested in my cars</h2>
          <ErrorNote error={err} />
          <ul className="space-y-3">
            {received.data.items.map((l: any) => (
              <li key={l.id} className="card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{l.name} · <a href={`tel:${l.phone}`} className="text-brand-700">{l.phone}</a></p>
                    <p className="text-sm text-slate-600">{l.listing?.title} · {l.type.replace('_', ' ').toLowerCase()} · {dateTime(l.createdAt)}</p>
                    {l.message && <p className="mt-1 text-sm">“{l.message}”</p>}
                  </div>
                  <Badge value={l.status} />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {['CONTACTED', 'WON', 'LOST', 'CLOSED'].map((s) => (
                    <button
                      key={s}
                      className="btn btn-secondary btn-sm"
                      disabled={l.status === s}
                      onClick={async () => {
                        try {
                          await api(`/leads/received/${l.id}/status`, { method: 'POST', body: { status: s } });
                          received.reload();
                        } catch (e) {
                          setErr(errorMessage(e));
                        }
                      }}
                    >
                      {s === 'WON' ? 'Sold to this buyer' : s.toLowerCase()}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
