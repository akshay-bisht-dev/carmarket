'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { ListingCard, type ListingCardData } from '@/components/listing-card';
import { CompareTray, CardActions } from '@/components/card-actions';
import { Empty, Loading, Notice } from '@/components/ui';

const KEY = 'cm_favs_offline';

/** Saved cars work offline: the last list is kept in localStorage (and the service worker caches the API + photos). */
export default function Favourites() {
  const [items, setItems] = useState<Array<ListingCardData & { status?: string }> | null>(null);
  const [recent, setRecent] = useState<ListingCardData[]>([]);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    api<Array<ListingCardData & { status?: string }>>('/me/favourites')
      .then((r) => {
        setItems(r);
        localStorage.setItem(KEY, JSON.stringify(r));
      })
      .catch(() => {
        setOffline(true);
        setItems(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
      });
    api<ListingCardData[]>('/me/recently-viewed').then(setRecent).catch(() => undefined);
  }, []);
  return (
    <div className="space-y-8 pb-20">
      <section>
        <h1 className="h1 mb-4">Saved cars</h1>
        {offline && <div className="mb-4"><Notice tone="warn">You are offline — showing the saved list from your last visit.</Notice></div>}
        {!items && <Loading />}
        {items?.length === 0 && <Empty title="No saved cars yet">Tap the heart on any car to save it. <Link href="/cars" className="text-brand-700">Browse cars</Link></Empty>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items?.map((l) => (
            <div key={l.id} className={l.status && l.status !== 'ACTIVE' ? 'opacity-60' : ''}>
              <ListingCard l={l} action={<CardActions id={l.id} title={l.title} />} />
              {l.status && l.status !== 'ACTIVE' && <p className="mt-1 text-xs text-slate-500">No longer available ({l.status.toLowerCase()})</p>}
            </div>
          ))}
        </div>
      </section>
      {recent.length > 0 && (
        <section>
          <h2 className="h2 mb-4 text-xl">Recently viewed</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">{recent.map((l) => <ListingCard key={l.id} l={l} />)}</div>
        </section>
      )}
      <CompareTray />
    </div>
  );
}
