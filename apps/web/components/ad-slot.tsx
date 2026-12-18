'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

interface Ad { id: string; name: string; imageUrl: string | null; targetUrl: string }

export function AdSlot({ placement, cityId }: { placement: 'HOME_BANNER' | 'SEARCH_TOP' | 'MODEL_PAGE'; cityId?: string }) {
  const [ads, setAds] = useState<Ad[]>([]);
  useEffect(() => {
    api<Ad[]>(`/ads?placement=${placement}${cityId ? `&cityId=${cityId}` : ''}`).then(setAds).catch(() => undefined);
  }, [placement, cityId]);
  if (!ads.length) return null;
  const ad = ads[0];
  return (
    <a
      href={ad.targetUrl}
      onClick={() => api(`/ads/${ad.id}/click`, { method: 'POST' }).catch(() => undefined)}
      rel="sponsored noopener"
      className="card flex items-center gap-4 overflow-hidden p-3 hover:border-brand-500"
    >
      {ad.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={ad.imageUrl} alt="" className="h-16 w-28 rounded object-cover" />
      ) : (
        <span className="flex h-16 w-28 items-center justify-center rounded bg-brand-50 text-xs font-semibold text-brand-700">Sponsored</span>
      )}
      <span className="text-sm font-medium">{ad.name}</span>
      <span className="ml-auto text-[11px] uppercase tracking-wide text-slate-400">Ad</span>
    </a>
  );
}
