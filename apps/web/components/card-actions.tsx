'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { GitCompare, Heart } from 'lucide-react';
import { api } from '@/lib/api';
import { useCompare } from '@/lib/hooks';
import { useApp } from './providers';

export function FavButton({ id, initial = false, withLabel = false }: { id: string; initial?: boolean; withLabel?: boolean }) {
  const { me, t } = useApp();
  const router = useRouter();
  const [on, setOn] = useState(initial);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? t('listing.saved') : t('listing.save')}
      onClick={async (e) => {
        e.preventDefault();
        if (!me) return router.push(`/login?next=${encodeURIComponent(location.pathname)}`);
        setOn(!on);
        try {
          await api(`/me/favourites/${id}`, { method: on ? 'DELETE' : 'PUT' });
        } catch {
          setOn(on);
        }
      }}
      className={withLabel ? 'btn btn-secondary' : 'rounded-full bg-white/90 p-2 shadow hover:bg-white'}
    >
      <Heart size={16} className={on ? 'fill-red-500 text-red-500' : ''} />
      {withLabel && (on ? t('listing.saved') : t('listing.save'))}
    </button>
  );
}

export function CompareToggle({ id, title, withLabel = false }: { id: string; title: string; withLabel?: boolean }) {
  const { t } = useApp();
  const c = useCompare();
  const on = c.has(id);
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={(e) => {
        e.preventDefault();
        if (!c.toggle({ id, title })) alert('You can compare up to 4 cars. Remove one first.');
      }}
      className={withLabel ? `btn ${on ? 'btn-primary' : 'btn-secondary'}` : `rounded-full p-2 shadow ${on ? 'bg-brand-600 text-white' : 'bg-white/90 hover:bg-white'}`}
      aria-label={t('listing.addCompare')}
    >
      <GitCompare size={16} />
      {withLabel && t('listing.addCompare')}
    </button>
  );
}

export function CardActions({ id, title }: { id: string; title: string }) {
  return (
    <div className="flex gap-1.5">
      <CompareToggle id={id} title={title} />
      <FavButton id={id} />
    </div>
  );
}

export function CompareTray() {
  const c = useCompare();
  const router = useRouter();
  if (c.items.length === 0) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Compare ({c.items.length}/4):</span>
        {c.items.map((i) => (
          <button key={i.id} onClick={() => c.toggle(i)} className="chip chip-on max-w-[14rem] truncate" title="Remove">
            {i.title} ×
          </button>
        ))}
        <div className="ml-auto flex gap-2">
          <button className="btn btn-ghost btn-sm" onClick={c.clear}>Clear</button>
          <button className="btn btn-primary btn-sm" disabled={c.items.length < 2} onClick={() => router.push(`/compare?ids=${c.items.map((i) => i.id).join(',')}`)}>
            Compare now
          </button>
        </div>
      </div>
    </div>
  );
}
