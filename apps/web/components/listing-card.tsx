import Link from 'next/link';
import { BadgeCheck, MapPin } from 'lucide-react';
import { inr, num, ownerLabel } from '@/lib/format';
import { enumLabel } from '@/lib/i18n';

export interface ListingCardData {
  id: string;
  slug: string;
  type: 'NEW' | 'USED';
  sellerType: 'DEALER' | 'INDIVIDUAL';
  title: string;
  year: number;
  kmDriven: number;
  ownerCount: number;
  fuel: string;
  transmission: string;
  pricePaise: number;
  priceKind: 'VERIFIED' | 'ESTIMATE';
  availability?: string;
  photoUrl: string | null;
  isFeatured?: boolean;
  city?: { name: string; slug: string } | null;
  dealer?: { displayName: string; slug: string; ratingAvg?: number | null } | null;
  distanceKm?: number;
}

export function ListingCard({ l, action }: { l: ListingCardData; action?: React.ReactNode }) {
  return (
    <article className="card group relative flex flex-col overflow-hidden transition hover:shadow-md">
      <Link href={`/cars/${l.slug}`} className="block aspect-[4/3] overflow-hidden bg-slate-100">
        {l.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={l.photoUrl} alt={l.title} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />
        ) : (
          <div className="flex h-full items-center justify-center text-slate-400">No photo</div>
        )}
      </Link>
      <div className="absolute left-2 top-2 flex gap-1">
        {l.isFeatured && <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[11px] font-bold text-amber-950">Featured</span>}
        <span className="rounded bg-white/90 px-1.5 py-0.5 text-[11px] font-semibold">{l.type === 'NEW' ? 'New' : 'Used'}</span>
      </div>
      {action && <div className="absolute right-2 top-2">{action}</div>}
      <div className="flex flex-1 flex-col p-3">
        <Link href={`/cars/${l.slug}`} className="line-clamp-2 font-semibold hover:text-brand-700">
          {l.title}
        </Link>
        <p className="mt-1 text-xs text-slate-500">
          {l.type === 'USED' ? `${num(l.kmDriven)} km · ${ownerLabel(l.ownerCount)} · ` : ''}
          {enumLabel(l.fuel)} · {enumLabel(l.transmission)}
        </p>
        <div className="mt-auto pt-3">
          <p className="text-lg font-bold">
            {inr(l.pricePaise, { compact: true })}{' '}
            {l.priceKind === 'VERIFIED' ? (
              <span className="inline-flex items-center gap-0.5 align-middle text-[11px] font-medium text-green-700"><BadgeCheck size={13} /> Verified</span>
            ) : (
              <span className="align-middle text-[11px] font-medium text-amber-700">Estimate</span>
            )}
          </p>
          <p className="mt-1 flex items-center gap-1 truncate text-xs text-slate-500">
            <MapPin size={12} /> {l.city?.name}
            {l.distanceKm !== undefined && ` · ${l.distanceKm} km away`}
            {' · '}
            {l.dealer ? l.dealer.displayName : 'Individual seller'}
          </p>
        </div>
      </div>
    </article>
  );
}
