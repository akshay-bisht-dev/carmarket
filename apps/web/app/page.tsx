import Link from 'next/link';
import { BadgeCheck, ShieldCheck, Tag } from 'lucide-react';
import { sfetch } from '@/lib/server';
import { getT } from '@/lib/locale';
import { BODY_TYPES, enumLabel } from '@/lib/i18n';
import { ListingCard, type ListingCardData } from '@/components/listing-card';
import { SearchBox } from '@/components/search-box';
import { Recommended } from '@/components/recommended';
import { AdSlot } from '@/components/ad-slot';
import { inr } from '@/lib/format';

export const revalidate = 120;

export default async function Home() {
  const { t, locale } = await getT();
  const [brands, featured, cities, articles, banners, models] = await Promise.all([
    sfetch<Array<{ id: string; name: string; slug: string; modelCount: number }>>('/catalog/brands'),
    sfetch<{ items: ListingCardData[] }>('/listings?type=USED&pageSize=8&sort=relevance'),
    sfetch<Array<{ name: string; nameHi: string | null; slug: string; isPopular: boolean }>>('/geo/cities'),
    sfetch<Array<{ slug: string; title: string; excerpt: string }>>('/cms/articles'),
    sfetch<Array<{ title: string; subtitle: string | null; ctaLabel: string | null; ctaUrl: string | null; locale: string }>>(`/cms/banners?placement=HOME_HERO`),
    sfetch<{ items: Array<{ name: string; slug: string; brand: { name: string; slug: string }; priceMinPaise: number; priceMaxPaise: number; bodyType: string }> }>('/catalog/models'),
  ]);
  const hero = banners?.find((b) => b.locale === locale) ?? banners?.[0];

  return (
    <>
      <section className="bg-gradient-to-br from-brand-700 to-brand-500 text-white">
        <div className="mx-auto max-w-5xl px-4 py-14 text-center sm:py-20">
          <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">{locale === 'hi' ? t('home.title') : (hero?.title ?? t('home.title'))}</h1>
          <p className="mx-auto mt-4 max-w-2xl text-brand-100">{locale === 'hi' ? t('home.subtitle') : (hero?.subtitle ?? t('home.subtitle'))}</p>
          <div className="mx-auto mt-8 max-w-2xl text-left text-ink">
            <SearchBox big />
          </div>
          <div className="mt-5 flex flex-wrap justify-center gap-2 text-sm">
            <Link href="/cars?type=USED" className="rounded-full bg-white/15 px-4 py-1.5 hover:bg-white/25">{t('nav.usedCars')}</Link>
            <Link href="/new-cars" className="rounded-full bg-white/15 px-4 py-1.5 hover:bg-white/25">{t('nav.newCars')}</Link>
            <Link href="/sell" className="rounded-full bg-white/15 px-4 py-1.5 hover:bg-white/25">{t('nav.sell')}</Link>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-3 px-4 py-6 sm:grid-cols-3">
        {[
          [ShieldCheck, t('home.trust1')],
          [BadgeCheck, t('home.trust2')],
          [Tag, t('home.trust3')],
        ].map(([Icon, text], i) => {
          const I = Icon as typeof ShieldCheck;
          return (
            <div key={i} className="flex items-center gap-3 rounded-xl bg-white p-4 text-sm font-medium shadow-sm">
              <I className="shrink-0 text-brand-600" /> {text as string}
            </div>
          );
        })}
      </section>

      <div className="mx-auto max-w-7xl space-y-12 px-4">
        <AdSlot placement="HOME_BANNER" />

        <section>
          <div className="mb-4 flex items-end justify-between">
            <h2 className="h2 text-xl">{t('home.featured')}</h2>
            <Link href="/cars?type=USED" className="text-sm font-medium text-brand-700">{t('common.viewAll')}</Link>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {featured?.items.map((l) => <ListingCard key={l.id} l={l} />)}
          </div>
        </section>

        <Recommended title={t('home.recommended')} />

        <section>
          <h2 className="h2 mb-4 text-xl">{t('home.popularBrands')}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {brands?.map((b) => (
              <Link key={b.id} href={`/brands/${b.slug}`} className="card flex flex-col items-center p-4 text-center hover:border-brand-500">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-lg font-bold text-brand-700">{b.name[0]}</span>
                <span className="mt-2 text-sm font-medium">{b.name}</span>
                <span className="text-xs text-slate-500">{b.modelCount} models</span>
              </Link>
            ))}
          </div>
        </section>

        <section>
          <h2 className="h2 mb-4 text-xl">{t('home.bodyTypes')}</h2>
          <div className="flex flex-wrap gap-2">
            {BODY_TYPES.map((b) => (
              <Link key={b} href={`/cars?bodyType=${b}`} className="chip px-4 py-2 text-sm">{enumLabel(b, locale)}</Link>
            ))}
            {[['Under ₹5 Lakh', 'maxPrice=500000'], ['₹5–10 Lakh', 'minPrice=500000&maxPrice=1000000'], ['₹10–20 Lakh', 'minPrice=1000000&maxPrice=2000000'], ['Above ₹20 Lakh', 'minPrice=2000000']].map(([l, q]) => (
              <Link key={q} href={`/cars?${q}`} className="chip px-4 py-2 text-sm">{l}</Link>
            ))}
          </div>
        </section>

        <section>
          <div className="mb-4 flex items-end justify-between">
            <h2 className="h2 text-xl">{t('nav.newCars')}</h2>
            <Link href="/new-cars" className="text-sm font-medium text-brand-700">{t('common.viewAll')}</Link>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {models?.items.slice(0, 8).map((m) => (
              <Link key={m.slug + m.brand.slug} href={`/models/${m.brand.slug}/${m.slug}`} className="card p-4 hover:border-brand-500">
                <p className="text-xs text-slate-500">{m.brand.name} · {enumLabel(m.bodyType, locale)}</p>
                <p className="font-semibold">{m.name}</p>
                <p className="mt-1 text-sm">{inr(m.priceMinPaise, { compact: true })} – {inr(m.priceMaxPaise, { compact: true })}</p>
                <p className="text-xs text-slate-500">Ex-showroom</p>
              </Link>
            ))}
          </div>
        </section>

        <section>
          <h2 className="h2 mb-4 text-xl">{t('home.cities')}</h2>
          <div className="flex flex-wrap gap-2">
            {cities?.filter((c) => c.isPopular).map((c) => (
              <Link key={c.slug} href={`/used-cars/${c.slug}`} className="chip px-4 py-2 text-sm">
                {locale === 'hi' && c.nameHi ? c.nameHi : c.name}
              </Link>
            ))}
          </div>
        </section>

        {articles && articles.length > 0 && (
          <section>
            <div className="mb-4 flex items-end justify-between">
              <h2 className="h2 text-xl">{t('home.guides')}</h2>
              <Link href="/articles" className="text-sm font-medium text-brand-700">{t('common.viewAll')}</Link>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {articles.slice(0, 3).map((a) => (
                <Link key={a.slug} href={`/articles/${a.slug}`} className="card p-5 hover:border-brand-500">
                  <p className="font-semibold">{a.title}</p>
                  <p className="muted mt-2 line-clamp-3">{a.excerpt}</p>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
