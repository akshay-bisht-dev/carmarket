import Link from 'next/link';
import type { Metadata } from 'next';
import { sfetch } from '@/lib/server';
import { getT } from '@/lib/locale';
import { BODY_TYPES, FUELS, enumLabel } from '@/lib/i18n';
import { ModelCard, type ModelCardData } from '@/components/model-card';

export const metadata: Metadata = {
  title: 'New cars in India – prices, variants & offers',
  description: 'Explore new car models with ex-showroom and on-road prices, variants, specifications and dealer offers.',
  alternates: { canonical: '/new-cars' },
};

type SP = Record<string, string | undefined>;

export default async function NewCars({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { t, locale } = await getT();
  const q = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as Array<[string, string]>);
  const [models, brands] = await Promise.all([
    sfetch<{ items: ModelCardData[]; total: number }>(`/catalog/models?${q}`),
    sfetch<Array<{ name: string; slug: string }>>('/catalog/brands'),
  ]);
  const link = (k: string, v: string | null) => {
    const n = new URLSearchParams(q);
    if (v === null || n.get(k) === v) n.delete(k);
    else n.set(k, v);
    return `/new-cars?${n}`;
  };
  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <h1 className="h1">{t('nav.newCars')}</h1>
      <p className="muted mt-1">{models?.total ?? 0} models · prices are ex-showroom; open a model for the on-road price in your city.</p>
      <div className="mt-5 space-y-3">
        <div className="flex flex-wrap gap-1.5">
          <Link href={link('brand', null)} className={`chip ${!sp.brand ? 'chip-on' : ''}`}>All brands</Link>
          {brands?.map((b) => <Link key={b.slug} href={link('brand', b.slug)} className={`chip ${sp.brand === b.slug ? 'chip-on' : ''}`}>{b.name}</Link>)}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {BODY_TYPES.map((b) => <Link key={b} href={link('bodyType', b)} className={`chip ${sp.bodyType === b ? 'chip-on' : ''}`}>{enumLabel(b, locale)}</Link>)}
          <span className="mx-1 w-px bg-slate-200" />
          {FUELS.map((f) => <Link key={f} href={link('fuel', f)} className={`chip ${sp.fuel === f ? 'chip-on' : ''}`}>{enumLabel(f, locale)}</Link>)}
          <span className="mx-1 w-px bg-slate-200" />
          {[['Under ₹10 L', '1000000'], ['Under ₹15 L', '1500000'], ['Under ₹25 L', '2500000']].map(([l, v]) => (
            <Link key={v} href={link('maxPrice', v)} className={`chip ${sp.maxPrice === v ? 'chip-on' : ''}`}>{l}</Link>
          ))}
        </div>
        <div className="flex items-center gap-2 text-sm">
          <span className="text-slate-500">{t('search.sort')}:</span>
          {[['popular', 'Popular'], ['price_asc', 'Price ↑'], ['price_desc', 'Price ↓'], ['name', 'Name']].map(([v, l]) => (
            <Link key={v} href={link('sort', v)} className={`chip ${(sp.sort ?? 'popular') === v ? 'chip-on' : ''}`}>{l}</Link>
          ))}
        </div>
      </div>
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {models?.items.map((m) => <ModelCard key={m.id} m={m} />)}
      </div>
      {models?.items.length === 0 && <p className="card mt-6 p-8 text-center">{t('search.empty')}</p>}
    </div>
  );
}
