import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sfetch, SITE } from '@/lib/server';
import { inr, date } from '@/lib/format';
import { enumLabel } from '@/lib/i18n';
import { ModelReviews, OnRoadCalculator } from '@/components/model-tools';
import { ListingCard, type ListingCardData } from '@/components/listing-card';
import { AdSlot } from '@/components/ad-slot';

/* eslint-disable @typescript-eslint/no-explicit-any */
async function load(brand: string, model: string) {
  return sfetch<any>(`/catalog/models/${brand}/${model}`);
}

export async function generateMetadata({ params }: { params: Promise<{ brand: string; model: string }> }): Promise<Metadata> {
  const { brand, model } = await params;
  const m = await load(brand, model);
  if (!m) return {};
  const name = `${m.brand.name} ${m.name}`;
  return {
    title: `${name} price, variants, specs & offers`,
    description: `${name} price starts at ${inr(m.priceMinPaise, { compact: true })} (ex-showroom). Compare ${m.variantCount} variants, check on-road price in your city, offers and owner reviews.`,
    alternates: { canonical: `/models/${brand}/${model}` },
  };
}

export default async function ModelPage({ params }: { params: Promise<{ brand: string; model: string }> }) {
  const { brand, model } = await params;
  const m = await load(brand, model);
  if (!m) notFound();
  const [stock, used] = await Promise.all([
    sfetch<{ items: ListingCardData[]; total: number }>(`/listings?model=${m.slug}&brand=${m.brand.slug}&type=NEW&pageSize=4`),
    sfetch<{ items: ListingCardData[]; total: number }>(`/listings?model=${m.slug}&brand=${m.brand.slug}&type=USED&pageSize=4`),
  ]);
  const variants = m.generations.flatMap((g: any) => g.variants.map((v: any) => ({ ...v, generation: g.name })));
  const current = m.generations[0];
  const name = `${m.brand.name} ${m.name}`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name,
    brand: { '@type': 'Brand', name: m.brand.name },
    category: enumLabel(m.bodyType),
    url: `${SITE}/models/${brand}/${model}`,
    offers: { '@type': 'AggregateOffer', priceCurrency: 'INR', lowPrice: m.priceMinPaise / 100, highPrice: m.priceMaxPaise / 100, offerCount: variants.length },
    ...(m.rating?.count ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: m.rating.average, reviewCount: m.rating.count } } : {}),
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <nav className="mb-3 text-sm text-slate-500" aria-label="Breadcrumb">
        <Link href="/new-cars" className="hover:underline">New cars</Link> / <Link href={`/brands/${m.brand.slug}`} className="hover:underline">{m.brand.name}</Link> / {m.name}
      </nav>
      <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
        <div className="space-y-6">
          <section className="card p-6">
            <h1 className="h1">{name}</h1>
            <p className="mt-1 text-slate-600">{m.description}</p>
            <p className="mt-4 text-2xl font-bold">{inr(m.priceMinPaise, { compact: true })} – {inr(m.priceMaxPaise, { compact: true })}</p>
            <p className="muted">Ex-showroom · {m.variantCount} variants · {current?.name}</p>
            <div className="mt-4 flex flex-wrap gap-2 text-sm">
              <span className="chip">{enumLabel(m.bodyType)}</span>
              {m.fuels.map((f: string) => <span key={f} className="chip">{enumLabel(f)}</span>)}
              {m.transmissions.map((f: string) => <span key={f} className="chip">{enumLabel(f)}</span>)}
              {m.seating.map((s: number) => <span key={s} className="chip">{s} seats</span>)}
            </div>
          </section>

          {m.offers.length > 0 && (
            <section className="card p-5">
              <h2 className="h2 mb-3">Dealer offers</h2>
              <ul className="space-y-2">
                {m.offers.map((o: any) => (
                  <li key={o.id} className="rounded-lg bg-green-50 p-3 text-sm">
                    <p className="font-semibold text-green-800">{o.title} — save {inr(o.discountPaise)}</p>
                    {o.description && <p className="text-green-900">{o.description}</p>}
                    <p className="text-xs text-green-700">
                      <Link href={`/dealers/${o.dealer.slug}`} className="underline">{o.dealer.displayName}</Link> · valid till {date(o.validTo)}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card overflow-x-auto p-5">
            <h2 className="h2 mb-3">Variants and prices</h2>
            <table className="table">
              <thead>
                <tr><th>Variant</th><th>Fuel / gearbox</th><th>Power</th><th>Mileage / range</th><th className="text-right">Ex-showroom</th></tr>
              </thead>
              <tbody>
                {variants.map((v: any) => (
                  <tr key={v.id}>
                    <td className="font-medium">{v.name}<span className="block text-xs text-slate-500">{v.generation}</span></td>
                    <td>{enumLabel(v.fuel)} · {enumLabel(v.transmission)}</td>
                    <td>{v.powerBhp ? `${v.powerBhp} bhp` : '—'}</td>
                    <td>{v.mileageKmpl ? `${v.mileageKmpl} km/l` : v.rangeKm ? `${v.rangeKm} km` : '—'}</td>
                    <td className="text-right font-medium">{inr(v.exShowroomPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {variants.length >= 2 && (
              <Link href={`/compare?variants=${variants.slice(0, 2).map((v: any) => v.id).join(',')}`} className="mt-3 inline-block text-sm font-medium text-brand-700">Compare variants →</Link>
            )}
          </section>

          <AdSlot placement="MODEL_PAGE" />

          {stock && stock.total > 0 && (
            <section>
              <h2 className="h2 mb-3">New {m.name} in dealer stock</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{stock.items.map((l) => <ListingCard key={l.id} l={l} />)}</div>
            </section>
          )}
          {used && used.total > 0 && (
            <section>
              <div className="mb-3 flex items-end justify-between">
                <h2 className="h2">Used {name} ({used.total})</h2>
                <Link href={`/cars?brand=${m.brand.slug}&model=${m.slug}&type=USED`} className="text-sm font-medium text-brand-700">View all</Link>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{used.items.map((l) => <ListingCard key={l.id} l={l} />)}</div>
            </section>
          )}

          <section className="card p-5">
            <h2 className="h2 mb-3">Owner reviews</h2>
            <ModelReviews modelId={m.id} />
          </section>
        </div>

        <aside className="lg:sticky lg:top-20 lg:self-start">
          <div className="card p-5">
            <h2 className="h2 mb-4">On-road price</h2>
            <OnRoadCalculator variants={variants} modelId={m.id} />
          </div>
        </aside>
      </div>
    </div>
  );
}
