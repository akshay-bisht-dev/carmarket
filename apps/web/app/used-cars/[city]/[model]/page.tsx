import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { sfetch } from '@/lib/server';
import { SearchResults, type SP } from '@/components/search-results';

type M = { name: string; slug: string; brand: { name: string; slug: string } };

async function resolve(citySlug: string, combo: string) {
  const [city, models] = await Promise.all([
    sfetch<{ name: string; slug: string }>(`/geo/cities/${citySlug}`, { revalidate: 3600 }),
    sfetch<{ items: M[] }>('/catalog/models', { revalidate: 3600 }),
  ]);
  const model = models?.items.find((m) => `${m.brand.slug}-${m.slug}` === combo);
  return city && model ? { city, model } : null;
}

export async function generateMetadata({ params }: { params: Promise<{ city: string; model: string }> }): Promise<Metadata> {
  const { city, model } = await params;
  const r = await resolve(city, model);
  if (!r) return {};
  const n = `${r.model.brand.name} ${r.model.name}`;
  return { title: `Used ${n} in ${r.city.name}`, description: `Verified used ${n} cars for sale in ${r.city.name}. Compare prices, km driven and ownership.`, alternates: { canonical: `/used-cars/${city}/${model}` } };
}

export default async function CityModelLanding({ params, searchParams }: { params: Promise<{ city: string; model: string }>; searchParams: Promise<SP> }) {
  const [{ city, model }, sp] = await Promise.all([params, searchParams]);
  const r = await resolve(city, model);
  if (!r) notFound();
  return (
    <SearchResults
      searchParams={sp}
      fixed={{ city: r.city.slug, type: 'USED', brand: r.model.brand.slug, model: r.model.slug }}
      heading={`Used ${r.model.brand.name} ${r.model.name} in ${r.city.name}`}
    />
  );
}
