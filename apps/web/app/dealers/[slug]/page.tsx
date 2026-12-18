import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BadgeCheck, Globe, MapPin, Phone, Star } from 'lucide-react';
import { sfetch, SITE } from '@/lib/server';
import { date, inr } from '@/lib/format';
import { ListingCard, type ListingCardData } from '@/components/listing-card';
import { DealerReviewForm } from '@/components/dealer-review';

/* eslint-disable @typescript-eslint/no-explicit-any */
const load = (slug: string) => sfetch<any>(`/dealers/${slug}`);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const d = await load((await params).slug);
  if (!d) return {};
  return { title: `${d.displayName} – verified car dealer`, description: d.description ?? `${d.displayName}: new and used cars, branches and reviews.`, alternates: { canonical: `/dealers/${d.slug}` } };
}

export default async function DealerPage({ params }: { params: Promise<{ slug: string }> }) {
  const d = await load((await params).slug);
  if (!d) notFound();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'AutoDealer',
    name: d.displayName,
    url: `${SITE}/dealers/${d.slug}`,
    telephone: d.phone,
    ...(d.ratingCount ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: d.ratingAvg, reviewCount: d.ratingCount } } : {}),
    location: d.branches.map((b: any) => ({ '@type': 'Place', name: b.name, address: { '@type': 'PostalAddress', streetAddress: b.address, addressLocality: b.city.name, postalCode: b.pincode, addressCountry: 'IN' }, geo: { '@type': 'GeoCoordinates', latitude: b.lat, longitude: b.lng } })),
  };
  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <section className="card p-6">
        <h1 className="h1 flex items-center gap-2">{d.displayName} <BadgeCheck className="text-brand-600" aria-label="Verified dealer" /></h1>
        {d.ratingCount > 0 && <p className="mt-1 flex items-center gap-1"><Star size={16} className="fill-amber-400 text-amber-400" /> {d.ratingAvg} · {d.ratingCount} reviews</p>}
        {d.description && <p className="mt-3 max-w-3xl text-slate-700">{d.description}</p>}
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          <a href={`tel:${d.phone}`} className="btn btn-primary btn-sm"><Phone size={14} /> Call</a>
          {d.whatsapp && <a href={`https://wa.me/${d.whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer" className="btn btn-sm bg-green-600 text-white">WhatsApp</a>}
          {d.website && <a href={d.website} target="_blank" rel="noopener noreferrer nofollow" className="btn btn-secondary btn-sm"><Globe size={14} /> Website</a>}
          <span className="muted self-center">Verified since {date(d.verifiedAt)}</span>
        </div>
      </section>

      <section>
        <h2 className="h2 mb-3 text-xl">Branches</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {d.branches.map((b: any) => (
            <div key={b.id} className="card p-4 text-sm">
              <p className="font-semibold">{b.name}{b.isPrimary && <span className="ml-2 text-xs text-brand-700">Main</span>}</p>
              <p className="mt-1 flex items-start gap-1 text-slate-600"><MapPin size={14} className="mt-0.5 shrink-0" /> {b.address}, {b.city.name} {b.pincode}</p>
              {b.hours && <p className="text-slate-600">{b.hours}</p>}
              {b.phone && <a href={`tel:${b.phone}`} className="text-brand-700">{b.phone}</a>}
              <a href={`https://www.google.com/maps/search/?api=1&query=${b.lat},${b.lng}`} target="_blank" rel="noopener noreferrer" className="ml-3 text-brand-700">Directions</a>
            </div>
          ))}
        </div>
      </section>

      {d.offers.length > 0 && (
        <section>
          <h2 className="h2 mb-3 text-xl">Current offers</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {d.offers.map((o: any) => (
              <div key={o.id} className="rounded-xl border border-green-200 bg-green-50 p-4 text-sm">
                <p className="font-semibold text-green-900">{o.model?.name ? `${o.model.name}: ` : ''}{o.title} — save {inr(o.discountPaise)}</p>
                {o.description && <p className="text-green-900">{o.description}</p>}
                <p className="text-xs text-green-700">Valid till {date(o.validTo)}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="h2 mb-3 text-xl">Cars in stock ({d.listings.length})</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{d.listings.map((l: ListingCardData) => <ListingCard key={l.id} l={l} />)}</div>
      </section>

      <section className="card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="h2">Customer reviews</h2>
          <DealerReviewForm dealerId={d.id} />
        </div>
        {d.reviews.length === 0 && <p className="muted">No reviews yet.</p>}
        <ul className="space-y-4">
          {d.reviews.map((r: any) => (
            <li key={r.id} className="border-b border-slate-100 pb-3 text-sm">
              <p className="flex items-center gap-1">{[1, 2, 3, 4, 5].map((i) => <Star key={i} size={13} className={i <= r.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} />)} <span className="ml-2 text-slate-500">{r.user.name} · {date(r.createdAt)}</span></p>
              {r.body && <p className="mt-1">{r.body}</p>}
              {r.dealerReply && <p className="mt-2 rounded bg-slate-50 p-2 text-slate-600"><strong>Dealer reply:</strong> {r.dealerReply}</p>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
