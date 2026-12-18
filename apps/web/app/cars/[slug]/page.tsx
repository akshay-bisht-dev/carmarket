import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BadgeCheck, MapPin, Star } from 'lucide-react';
import { sfetch, SITE } from '@/lib/server';
import { getT } from '@/lib/locale';
import { date, emiCalc, inr, num, ownerLabel } from '@/lib/format';
import { enumLabel } from '@/lib/i18n';
import { Gallery } from '@/components/gallery';
import { ListingContact } from '@/components/listing-contact';
import { CompareToggle, CompareTray, FavButton } from '@/components/card-actions';
import { EmiWidget } from '@/components/emi-widget';
import { ListingCard, type ListingCardData } from '@/components/listing-card';
import { ViewTracker } from '@/components/view-tracker';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Listing = any;

async function load(slug: string) {
  return sfetch<Listing>(`/listings/${encodeURIComponent(slug)}`, { auth: true });
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const l = await load((await params).slug);
  if (!l) return { title: 'Car not found' };
  const desc = `${l.title} for ${inr(l.pricePaise, { compact: true })} in ${l.city.name}. ${l.type === 'USED' ? `${num(l.kmDriven)} km, ${ownerLabel(l.ownerCount)}, ` : ''}${enumLabel(l.fuel)}, ${enumLabel(l.transmission)}.`;
  return {
    title: `${l.title} in ${l.city.name}`,
    description: desc,
    alternates: { canonical: `/cars/${l.slug}` },
    openGraph: { title: l.title, description: desc, images: l.photos[0]?.url ? [l.photos[0].url] : [] },
  };
}

export default async function ListingPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [l, { t, locale }] = await Promise.all([load(slug), getT()]);
  if (!l) notFound();
  const model = l.variant.generation.model;
  const brand = model.brand;
  const price = l.pricePaise / 100;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Car',
    name: l.title,
    brand: { '@type': 'Brand', name: brand.name },
    model: model.name,
    vehicleModelDate: String(l.year),
    fuelType: enumLabel(l.fuel),
    vehicleTransmission: enumLabel(l.transmission),
    itemCondition: l.type === 'NEW' ? 'https://schema.org/NewCondition' : 'https://schema.org/UsedCondition',
    mileageFromOdometer: { '@type': 'QuantitativeValue', value: l.kmDriven, unitCode: 'KMT' },
    color: l.color ?? undefined,
    image: l.photos.map((p: { url: string }) => p.url),
    url: `${SITE}/cars/${l.slug}`,
    offers: {
      '@type': 'Offer',
      price,
      priceCurrency: 'INR',
      availability: l.availability === 'IN_STOCK' ? 'https://schema.org/InStock' : 'https://schema.org/LimitedAvailability',
      seller: l.dealer ? { '@type': 'AutoDealer', name: l.dealer.displayName } : { '@type': 'Person', name: 'Individual seller' },
    },
  };

  const overview: Array<[string, string]> = [
    [t('common.year'), String(l.year)],
    ...(l.type === 'USED' ? ([[t('common.km'), `${num(l.kmDriven)} km`], [t('common.owners'), ownerLabel(l.ownerCount)]] as Array<[string, string]>) : []),
    [t('common.fuel'), enumLabel(l.fuel, locale)],
    [t('common.transmission'), enumLabel(l.transmission, locale)],
    ['Body type', enumLabel(l.bodyType, locale)],
    ...(l.color ? ([[t('common.color'), l.color]] as Array<[string, string]>) : []),
    [t('common.seats'), String(l.variant.seating ?? '—')],
    ...(l.registrationMasked ? ([['Registration', l.registrationMasked]] as Array<[string, string]>) : []),
    ...(l.insuranceValidTill ? ([['Insurance valid till', date(l.insuranceValidTill)]] as Array<[string, string]>) : []),
    [t('common.city'), l.city.name],
  ];
  const keySpecs: Array<[string, string | number | null]> = [
    ['Engine', l.variant.engineCc ? `${l.variant.engineCc} cc` : null],
    ['Battery', l.variant.batteryKwh ? `${l.variant.batteryKwh} kWh` : null],
    ['Power', l.variant.powerBhp ? `${l.variant.powerBhp} bhp` : null],
    ['Torque', l.variant.torqueNm ? `${l.variant.torqueNm} Nm` : null],
    ['Mileage', l.variant.mileageKmpl ? `${l.variant.mileageKmpl} km/l` : null],
    ['Range', l.variant.rangeKm ? `${l.variant.rangeKm} km` : null],
  ];
  const specs = (l.variant.specs ?? {}) as Record<string, Record<string, string | number | null>>;
  const report = l.inspectionReport as null | { overallScore: number; summary: string; inspectorName: string; checklist: Array<{ section: string; item: string; condition: string; note?: string }>; createdAt: string };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 pb-24">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <ViewTracker event="listing_view" props={{ listingId: l.id }} />
      <nav className="mb-3 text-sm text-slate-500" aria-label="Breadcrumb">
        <Link href="/" className="hover:underline">Home</Link> / <Link href={`/cars?type=${l.type}`} className="hover:underline">{l.type === 'NEW' ? t('nav.newCars') : t('nav.usedCars')}</Link> /{' '}
        <Link href={`/brands/${brand.slug}`} className="hover:underline">{brand.name}</Link> / <Link href={`/models/${brand.slug}/${model.slug}`} className="hover:underline">{model.name}</Link>
      </nav>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Gallery photos={l.photos} title={l.title} />

          <section className="card p-5">
            <h2 className="h2 mb-4">{t('listing.overview')}</h2>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {overview.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs text-slate-500">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          {l.description && (
            <section className="card p-5">
              <h2 className="h2 mb-2">{t('listing.description')}</h2>
              <p className="whitespace-pre-line text-slate-700">{l.description}</p>
            </section>
          )}

          {report && (
            <section className="card p-5">
              <h2 className="h2 mb-2">{t('listing.inspectionReport')}</h2>
              <p className="text-3xl font-bold text-green-700">{report.overallScore}<span className="text-base text-slate-500">/100</span></p>
              <p className="mt-2 text-slate-700">{report.summary}</p>
              <p className="muted mt-1">Inspected by {report.inspectorName} on {date(report.createdAt)}</p>
              <table className="table mt-4">
                <thead><tr><th>Section</th><th>Item</th><th>Condition</th><th>Note</th></tr></thead>
                <tbody>
                  {report.checklist.map((c, i) => (
                    <tr key={i}><td>{c.section}</td><td>{c.item}</td><td>{c.condition}</td><td>{c.note ?? ''}</td></tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section className="card p-5">
            <h2 className="h2 mb-4">{t('listing.specs')} — {l.variant.name}</h2>
            <dl className="mb-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
              {keySpecs.filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className="rounded-lg bg-slate-50 p-3">
                  <dt className="text-xs text-slate-500">{k}</dt>
                  <dd className="font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            {Object.entries(specs).map(([group, rows]) => (
              <div key={group} className="mb-4">
                <h3 className="mb-1 text-sm font-semibold">{group}</h3>
                <table className="table">
                  <tbody>
                    {Object.entries(rows).map(([k, v]) => (
                      <tr key={k}><td className="w-1/2 text-slate-500">{k}</td><td>{v === null ? '—' : String(v)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
            {l.variant.features?.length > 0 && (
              <>
                <h3 className="mb-2 mt-4 text-sm font-semibold">{t('listing.features')}</h3>
                <ul className="grid gap-1 text-sm sm:grid-cols-2">
                  {l.variant.features.map((f: string) => <li key={f} className="flex items-center gap-2"><BadgeCheck size={14} className="text-green-600" /> {f}</li>)}
                </ul>
              </>
            )}
          </section>

          {l.priceHistory?.length > 1 && (
            <section className="card p-5">
              <h2 className="h2 mb-2">{t('listing.priceHistory')}</h2>
              <ul className="divide-y divide-slate-100 text-sm">
                {l.priceHistory.map((p: { pricePaise: number; priceKind: string; createdAt: string }, i: number) => (
                  <li key={i} className="flex justify-between py-2">
                    <span>{date(p.createdAt)}</span>
                    <span className="font-medium">{inr(p.pricePaise)} <span className="text-xs text-slate-500">{p.priceKind === 'VERIFIED' ? 'verified' : 'estimate'}</span></span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <div className="card p-5">
            <h1 className="text-xl font-bold">{l.title}</h1>
            <p className="mt-1 flex items-center gap-1 text-sm text-slate-500"><MapPin size={14} /> {l.city.name}{l.pincode ? ` – ${l.pincode}` : ''}</p>
            <p className="mt-4 text-3xl font-bold">{inr(l.pricePaise)}</p>
            <p className="mt-1 text-sm">
              {l.priceKind === 'VERIFIED' ? (
                <span className="inline-flex items-center gap-1 font-medium text-green-700"><BadgeCheck size={14} /> {t('listing.verifiedPrice')}</span>
              ) : (
                <span className="font-medium text-amber-700">{t('listing.estimate')} — confirm with the seller</span>
              )}
              {l.negotiable && <span className="ml-2 text-slate-500">· {t('listing.negotiable')}</span>}
            </p>
            {l.type === 'NEW' && l.stockCount > 0 && <p className="mt-1 text-sm text-slate-500">{t('listing.stock', { n: l.stockCount })}</p>}
            <p className="mt-2 text-sm text-brand-700">{t('listing.emi', { amount: inr(Math.round(emiCalc(price * 0.8, 9.5, 60)) * 100) })}</p>
            <div className="mt-4 flex gap-2">
              <FavButton id={l.id} initial={l.isFavourite} withLabel />
              <CompareToggle id={l.id} title={l.title} withLabel />
            </div>
            <div className="mt-4">
              <ListingContact listing={{ id: l.id, title: l.title, type: l.type, sellerType: l.sellerType, status: l.status }} />
            </div>
          </div>

          <div className="card p-5">
            {l.dealer ? (
              <>
                <p className="text-xs uppercase tracking-wide text-slate-500">{t('listing.dealer')}</p>
                <Link href={`/dealers/${l.dealer.slug}`} className="mt-1 flex items-center gap-1 font-semibold hover:text-brand-700">
                  {l.dealer.displayName} {l.dealer.status === 'VERIFIED' && <BadgeCheck size={16} className="text-brand-600" aria-label="Verified dealer" />}
                </Link>
                {l.dealer.ratingCount > 0 && (
                  <p className="flex items-center gap-1 text-sm"><Star size={14} className="fill-amber-400 text-amber-400" /> {l.dealer.ratingAvg} ({l.dealer.ratingCount} reviews)</p>
                )}
                {l.branch && (
                  <p className="mt-2 text-sm text-slate-600">{l.branch.name}<br />{l.branch.address}<br />{l.branch.hours}</p>
                )}
              </>
            ) : (
              <>
                <p className="text-xs uppercase tracking-wide text-slate-500">{t('listing.individual')}</p>
                <p className="mt-1 font-semibold">{l.seller?.name ?? 'Owner'}</p>
                <p className="muted mt-1">Listing reviewed and approved by CarMarket.</p>
              </>
            )}
          </div>

          <div className="card p-5">
            <h2 className="h2 mb-3">EMI calculator</h2>
            <EmiWidget price={price} />
            <Link href={`/finance?amount=${Math.round(price * 0.8)}`} className="mt-3 block text-sm font-medium text-brand-700">Compare loan offers →</Link>
          </div>
        </aside>
      </div>

      {l.similar?.length > 0 && (
        <section className="mt-10">
          <h2 className="h2 mb-4 text-xl">{t('listing.similar')}</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {l.similar.map((s: ListingCardData) => <ListingCard key={s.id} l={s} />)}
          </div>
        </section>
      )}
      <CompareTray />
    </div>
  );
}
