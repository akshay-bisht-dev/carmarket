import Link from 'next/link';
import { inr } from '@/lib/format';
import { enumLabel } from '@/lib/i18n';

export interface ModelCardData {
  id: string;
  name: string;
  slug: string;
  bodyType: string;
  imageUrl: string | null;
  brand: { name: string; slug: string };
  priceMinPaise: number | null;
  priceMaxPaise: number | null;
  fuels: string[];
  transmissions: string[];
  variantCount: number;
}

export function ModelCard({ m }: { m: ModelCardData }) {
  return (
    <Link href={`/models/${m.brand.slug}/${m.slug}`} className="card flex flex-col p-4 hover:border-brand-500">
      <div className="mb-3 flex aspect-[16/9] items-center justify-center rounded-lg bg-gradient-to-br from-slate-100 to-slate-200 text-2xl font-bold text-slate-400">
        {m.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={m.imageUrl} alt={`${m.brand.name} ${m.name}`} className="h-full w-full rounded-lg object-cover" />
        ) : (
          m.name
        )}
      </div>
      <p className="text-xs text-slate-500">{m.brand.name} · {enumLabel(m.bodyType)}</p>
      <p className="text-lg font-semibold">{m.name}</p>
      <p className="mt-1 font-medium">
        {inr(m.priceMinPaise, { compact: true })}
        {m.priceMaxPaise && m.priceMaxPaise !== m.priceMinPaise ? ` – ${inr(m.priceMaxPaise, { compact: true })}` : ''}
      </p>
      <p className="text-xs text-slate-500">Ex-showroom · {m.variantCount} variants</p>
      <p className="mt-2 text-xs text-slate-600">{m.fuels.map((f) => enumLabel(f)).join(', ')} · {m.transmissions.map((f) => enumLabel(f)).join(', ')}</p>
    </Link>
  );
}
