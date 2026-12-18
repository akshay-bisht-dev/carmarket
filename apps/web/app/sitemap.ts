import type { MetadataRoute } from 'next';
import { sfetch, SITE } from '@/lib/server';

// Rendered per request (not at build time, when the API may be unreachable); sfetch caches upstream calls.
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [brands, models, cities, dealers, articles] = await Promise.all([
    sfetch<Array<{ slug: string }>>('/catalog/brands'),
    sfetch<{ items: Array<{ slug: string; brand: { slug: string } }> }>('/catalog/models?pageSize=500'),
    sfetch<Array<{ slug: string; isPopular: boolean }>>('/geo/cities'),
    sfetch<Array<{ slug: string }>>('/dealers'),
    sfetch<Array<{ slug: string; publishedAt: string }>>('/cms/articles'),
  ]);
  const listings: Array<{ slug: string; publishedAt: string }> = [];
  for (let page = 1; page <= 20; page++) {
    const r = await sfetch<{ items: Array<{ slug: string; publishedAt: string }>; totalPages: number }>(`/listings?pageSize=60&page=${page}&sort=newest`);
    if (!r) break;
    listings.push(...r.items);
    if (page >= r.totalPages) break;
  }
  const u = (p: string, priority = 0.6, lastModified?: string) => ({ url: `${SITE}${p}`, priority, ...(lastModified ? { lastModified } : {}) });
  return [
    u('/', 1),
    u('/cars?type=USED', 0.9),
    u('/new-cars', 0.9),
    u('/dealers', 0.7),
    u('/sell', 0.7),
    u('/tools/emi', 0.5),
    u('/tools/valuation', 0.5),
    u('/tools/on-road', 0.5),
    u('/finance', 0.5),
    u('/insurance', 0.5),
    ...(brands ?? []).map((b) => u(`/brands/${b.slug}`, 0.8)),
    ...(models?.items ?? []).map((m) => u(`/models/${m.brand.slug}/${m.slug}`, 0.8)),
    ...(cities ?? []).map((c) => u(`/used-cars/${c.slug}`, c.isPopular ? 0.8 : 0.6)),
    ...(cities ?? []).filter((c) => c.isPopular).flatMap((c) => (models?.items ?? []).map((m) => u(`/used-cars/${c.slug}/${m.brand.slug}-${m.slug}`, 0.5))),
    ...(dealers ?? []).map((d) => u(`/dealers/${d.slug}`, 0.6)),
    ...listings.map((l) => u(`/cars/${l.slug}`, 0.7, l.publishedAt)),
    ...(articles ?? []).map((a) => u(`/articles/${a.slug}`, 0.5, a.publishedAt)),
  ];
}
