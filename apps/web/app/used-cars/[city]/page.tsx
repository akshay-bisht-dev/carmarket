import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { sfetch } from '@/lib/server';
import { getT } from '@/lib/locale';
import { SearchResults, type SP } from '@/components/search-results';

type City = { id: string; name: string; nameHi: string | null; slug: string; state?: { name: string } };
const loadCity = (slug: string) => sfetch<City>(`/geo/cities/${slug}`, { revalidate: 3600 });

export async function generateMetadata({ params }: { params: Promise<{ city: string }> }): Promise<Metadata> {
  const c = await loadCity((await params).city);
  if (!c) return {};
  return {
    title: `Used cars in ${c.name} – verified second-hand cars for sale`,
    description: `Buy verified used cars in ${c.name} from trusted dealers and owners. Every listing is reviewed before it goes live.`,
    alternates: { canonical: `/used-cars/${c.slug}` },
  };
}

export default async function CityLanding({ params, searchParams }: { params: Promise<{ city: string }>; searchParams: Promise<SP> }) {
  const [{ city }, sp, { locale }] = await Promise.all([params, searchParams, getT()]);
  const c = await loadCity(city);
  if (!c) notFound();
  const name = locale === 'hi' && c.nameHi ? c.nameHi : c.name;
  const models = await sfetch<{ items: Array<{ name: string; slug: string; brand: { name: string; slug: string } }> }>('/catalog/models', { revalidate: 3600 });
  return (
    <>
      <SearchResults searchParams={sp} fixed={{ city: c.slug, type: 'USED' }} heading={locale === 'hi' ? `${name} में पुरानी कारें` : `Used cars in ${name}`} />
      <div className="mx-auto -mt-16 max-w-7xl px-4">
        <h2 className="h2 mb-2">Popular used models in {c.name}</h2>
        <div className="flex flex-wrap gap-2">
          {models?.items.slice(0, 16).map((m) => (
            <Link key={m.brand.slug + m.slug} href={`/used-cars/${c.slug}/${m.brand.slug}-${m.slug}`} className="chip">Used {m.brand.name} {m.name}</Link>
          ))}
        </div>
      </div>
    </>
  );
}
