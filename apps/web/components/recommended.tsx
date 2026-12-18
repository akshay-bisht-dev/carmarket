'use client';

import { useEffect, useState } from 'react';
import { ListingCard, type ListingCardData } from './listing-card';
import { api } from '@/lib/api';

export function Recommended({ title }: { title: string }) {
  const [items, setItems] = useState<ListingCardData[] | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  useEffect(() => {
    api<{ items: ListingCardData[]; reason?: string } | ListingCardData[]>('/listings/recommended')
      .then((r) => {
        if (Array.isArray(r)) {
          setItems(r);
          setReason((r[0] as { reason?: string } | undefined)?.reason ?? null);
        }
        else {
          setItems(r.items);
          setReason(r.reason ?? null);
        }
      })
      .catch(() => setItems([]));
  }, []);
  if (!items?.length) return null;
  return (
    <section>
      <h2 className="h2 text-xl">{title}</h2>
      {reason && <p className="muted mb-4">{reason}</p>}
      <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 ${reason ? '' : 'mt-4'}`}>
        {items.slice(0, 8).map((l) => <ListingCard key={l.id} l={l} />)}
      </div>
    </section>
  );
}
