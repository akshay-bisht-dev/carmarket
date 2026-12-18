import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sfetch } from '@/lib/server';
import { ModelCard, type ModelCardData } from '@/components/model-card';
import { ListingCard, type ListingCardData } from '@/components/listing-card';

type Brand = { id: string; name: string; slug: string; country: string | null; modelCount: number };

async function brandOf(slug: string) {
  return (await sfetch<Brand[]>('/catalog/brands', { revalidate: 3600 }))?.find((b) => b.slug === slug) ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ brand: string }> }): Promise<Metadata> {
  const b = await brandOf((await params).brand);
  if (!b) return {};
  return { title: `${b.name} cars – new models, prices & used ${b.name} cars`, description: `Explore ${b.modelCount} ${b.name} models with prices, variants and offers, plus verified used ${b.name} cars for sale.`, alternates: { canonical: `/brands/${b.slug}` } };
}

export default async function BrandPage({ params }: { params: Promise<{ brand: string }> }) {
  const { brand } = await params;
  const b = await brandOf(brand);
  if (!b) notFound();
  const [models, used] = await Promise.all([
    sfetch<{ items: ModelCardData[] }>(`/catalog/models?brand=${b.slug}`),
    sfetch<{ items: ListingCardData[]; total: number }>(`/listings?brand=${b.slug}&type=USED&pageSize=4`),
  ]);
  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-6">
      <div>
        <h1 className="h1">{b.name} cars</h1>
        <p className="muted mt-1">{b.modelCount} models{b.country ? ` · ${b.country}` : ''}</p>
      </div>
      <section>
        <h2 className="h2 mb-4 text-xl">New {b.name} models</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{models?.items.map((m) => <ModelCard key={m.id} m={m} />)}</div>
      </section>
      {used && used.total > 0 && (
        <section>
          <div className="mb-4 flex items-end justify-between">
            <h2 className="h2 text-xl">Used {b.name} cars ({used.total})</h2>
            <Link href={`/cars?brand=${b.slug}&type=USED`} className="text-sm font-medium text-brand-700">View all</Link>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{used.items.map((l) => <ListingCard key={l.id} l={l} />)}</div>
        </section>
      )}
    </div>
  );
}
