import { z } from 'zod';
import { Client as OpenSearchClient } from '@opensearch-project/opensearch';
import { BodyType, FuelType, Prisma, Transmission } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { env } from '../config/env.js';
import { zCsv, zRupees } from '../lib/route.js';
import { cached } from '../lib/redis.js';
import { haversineKm, rupeesToPaise } from '../lib/util.js';
import { registerJob } from '../lib/queue.js';
import { logger } from '../lib/logger.js';
import { listingCardSelect, toCard } from './listingService.js';

export const searchQuery = z.object({
  q: z.string().max(200).optional(),
  type: z.enum(['NEW', 'USED']).optional(),
  brand: zCsv, // brand slugs
  model: zCsv, // model slugs
  bodyType: zCsv,
  fuel: zCsv,
  transmission: zCsv,
  sellerType: z.enum(['DEALER', 'INDIVIDUAL']).optional(),
  dealer: z.string().optional(), // dealer slug
  minPrice: zRupees.optional(),
  maxPrice: zRupees.optional(),
  minYear: z.coerce.number().int().optional(),
  maxYear: z.coerce.number().int().optional(),
  maxKm: z.coerce.number().int().optional(),
  maxOwners: z.coerce.number().int().optional(),
  minSeats: z.coerce.number().int().optional(),
  city: z.string().optional(), // city slug
  pincode: z.string().regex(/^\d{6}$/).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(1).max(500).optional(),
  sort: z.enum(['relevance', 'price_asc', 'price_desc', 'year_desc', 'km_asc', 'newest', 'distance']).default('relevance'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(20),
  smart: z.enum(['true', 'false']).optional(), // parse `q` as natural language
});
export type SearchQuery = z.infer<typeof searchQuery>;

// ─────────────── Natural-language query parsing ───────────────

const FUEL_WORDS: Record<string, FuelType> = {
  petrol: 'PETROL', पेट्रोल: 'PETROL', diesel: 'DIESEL', डीजल: 'DIESEL', डीज़ल: 'DIESEL', cng: 'CNG', सीएनजी: 'CNG',
  electric: 'ELECTRIC', ev: 'ELECTRIC', इलेक्ट्रिक: 'ELECTRIC', hybrid: 'HYBRID', हाइब्रिड: 'HYBRID', lpg: 'LPG',
};
const BODY_WORDS: Record<string, BodyType> = {
  suv: 'SUV', एसयूवी: 'SUV', sedan: 'SEDAN', सेडान: 'SEDAN', hatchback: 'HATCHBACK', hatch: 'HATCHBACK', हैचबैक: 'HATCHBACK',
  muv: 'MUV', mpv: 'MUV', coupe: 'COUPE', convertible: 'CONVERTIBLE', pickup: 'PICKUP', van: 'VAN',
};
const AUTO: Transmission[] = ['AUTOMATIC', 'AMT', 'CVT', 'DCT'];
const TRANS_WORDS: Record<string, Transmission[]> = {
  automatic: AUTO, auto: AUTO, ऑटोमैटिक: AUTO, manual: ['MANUAL'], मैनुअल: ['MANUAL'], amt: ['AMT'], cvt: ['CVT'], dct: ['DCT'],
};

const UNIT = String.raw`(lakh|lakhs|lac|lacs|l|लाख|crore|cr|करोड़|k|thousand)?`;
function amount(n: string, unit?: string) {
  const v = parseFloat(n.replace(/,/g, ''));
  const u = (unit ?? '').toLowerCase();
  if (['lakh', 'lakhs', 'lac', 'lacs', 'l', 'लाख'].includes(u)) return v * 100_000;
  if (['crore', 'cr', 'करोड़'].includes(u)) return v * 10_000_000;
  if (['k', 'thousand'].includes(u)) return v * 1_000;
  return v < 1000 ? v * 100_000 : v; // "under 8" in a car context means 8 lakh
}

interface Vocab {
  brands: Array<{ slug: string; name: string }>;
  models: Array<{ slug: string; name: string; brandSlug: string }>;
  cities: Array<{ slug: string; name: string; nameHi: string | null }>;
}

const vocab = () =>
  cached<Vocab>('search:vocab', 600, async () => ({
    brands: await prisma.brand.findMany({ where: { isActive: true }, select: { slug: true, name: true } }),
    models: (await prisma.model.findMany({ where: { isActive: true }, select: { slug: true, name: true, brand: { select: { slug: true } } } })).map((m) => ({ slug: m.slug, name: m.name, brandSlug: m.brand.slug })),
    cities: await prisma.city.findMany({ select: { slug: true, name: true, nameHi: true } }),
  }));

/** Turns "automatic diesel SUV under 15 lakh in Pune, 2019 or newer" into structured filters. */
export async function parseNaturalQuery(text: string): Promise<{ filters: Partial<SearchQuery>; remaining: string; understood: string[] }> {
  let s = ` ${text.toLowerCase().replace(/[,]/g, ' ')} `;
  const f: Partial<SearchQuery> = {};
  const understood: string[] = [];
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = s.match(re);
    if (m) {
      fn(m);
      s = s.replace(m[0], ' ');
    }
  };
  const num = String.raw`(\d+(?:[.,]\d+)?)`;
  take(new RegExp(String.raw`between\s+${num}\s*${UNIT}\s+(?:and|to|-)\s+${num}\s*${UNIT}`), (m) => {
    f.minPrice = amount(m[1]!, m[2] ?? m[4]);
    f.maxPrice = amount(m[3]!, m[4]);
    understood.push(`price ₹${f.minPrice.toLocaleString('en-IN')}–₹${f.maxPrice.toLocaleString('en-IN')}`);
  });
  take(new RegExp(String.raw`(?:under|below|less than|upto|up to|within|max|<|से कम)\s*(?:rs\.?|₹|inr)?\s*${num}\s*${UNIT}(?!\s*km)`), (m) => {
    f.maxPrice = amount(m[1]!, m[2]);
    understood.push(`under ₹${f.maxPrice.toLocaleString('en-IN')}`);
  });
  take(new RegExp(String.raw`${num}\s*${UNIT}\s*(?:से कम|तक)`), (m) => {
    f.maxPrice = amount(m[1]!, m[2]);
    understood.push(`under ₹${f.maxPrice.toLocaleString('en-IN')}`);
  });
  take(new RegExp(String.raw`(?:above|over|more than|min|>)\s*(?:rs\.?|₹)?\s*${num}\s*${UNIT}(?!\s*km)`), (m) => {
    f.minPrice = amount(m[1]!, m[2]);
    understood.push(`over ₹${f.minPrice.toLocaleString('en-IN')}`);
  });
  take(/(?:under|below|less than|within|upto)\s*(\d[\d,]*)\s*(k)?\s*(?:km|kms|kilometers?)/, (m) => {
    f.maxKm = parseInt(m[1]!.replace(/,/g, ''), 10) * (m[2] ? 1000 : 1);
    understood.push(`under ${f.maxKm} km`);
  });
  take(/(?:after|from|newer than|since)\s*((?:19|20)\d{2})|((?:19|20)\d{2})\s*(?:\+|or newer|onwards|and above)/, (m) => {
    f.minYear = parseInt((m[1] ?? m[2])!, 10);
    understood.push(`${f.minYear} or newer`);
  });
  take(/(?:before|older than)\s*((?:19|20)\d{2})/, (m) => {
    f.maxYear = parseInt(m[1]!, 10) - 1;
    understood.push(`before ${m[1]}`);
  });
  take(/\b(\d)\s*(?:seater|seats|सीटर)/, (m) => {
    f.minSeats = parseInt(m[1]!, 10);
    understood.push(`${f.minSeats}+ seats`);
  });
  take(/\b(?:first|1st|single|one)\s*owner\b/, () => {
    f.maxOwners = 1;
    understood.push('first owner');
  });
  take(/\b(used|second[- ]hand|pre[- ]owned|पुरानी|सेकंड हैंड)\b/, () => {
    f.type = 'USED';
    understood.push('used');
  });
  take(/\b(new|brand new|नई)\b/, () => {
    f.type = 'NEW';
    understood.push('new');
  });

  const words = s.split(/\s+/).filter(Boolean);
  const fuels = new Set<string>(), bodies = new Set<string>(), trans = new Set<string>();
  for (const w of words) {
    if (FUEL_WORDS[w]) fuels.add(FUEL_WORDS[w]);
    if (BODY_WORDS[w] || BODY_WORDS[w.replace(/s$/, '')]) bodies.add(BODY_WORDS[w] ?? BODY_WORDS[w.replace(/s$/, '')]!);
    if (TRANS_WORDS[w]) TRANS_WORDS[w].forEach((t) => trans.add(t));
  }
  const strip = (dict: Record<string, unknown>) => {
    s = s.split(/\s+/).filter((w) => !(w in dict) && !(w.replace(/s$/, '') in dict)).join(' ');
  };
  if (fuels.size) (f.fuel = [...fuels]), understood.push([...fuels].join('/').toLowerCase()), strip(FUEL_WORDS);
  if (bodies.size) (f.bodyType = [...bodies]), understood.push([...bodies].join('/').toLowerCase()), strip(BODY_WORDS);
  if (trans.size) (f.transmission = [...trans]), understood.push(trans.has('MANUAL') ? 'manual' : 'automatic'), strip(TRANS_WORDS);

  const v = await vocab();
  s = ` ${s} `;
  for (const c of [...v.cities].sort((a, b) => b.name.length - a.name.length)) {
    const names = [c.name.toLowerCase(), c.slug.replace(/-/g, ' '), c.nameHi].filter(Boolean) as string[];
    const hit = names.find((n) => s.includes(` ${n} `));
    if (hit) {
      f.city = c.slug;
      understood.push(`in ${c.name}`);
      s = s.replace(` ${hit} `, ' ');
      break;
    }
  }
  const models = v.models.filter((m) => s.includes(` ${m.name.toLowerCase()} `));
  if (models.length) {
    f.model = models.map((m) => m.slug);
    understood.push(models.map((m) => m.name).join(', '));
    models.forEach((m) => (s = s.replace(` ${m.name.toLowerCase()} `, ' ')));
  }
  const brands = v.brands.filter((b) => s.includes(` ${b.name.toLowerCase()} `) || s.includes(` ${b.slug} `));
  if (brands.length) {
    f.brand = brands.map((b) => b.slug);
    understood.push(brands.map((b) => b.name).join(', '));
    brands.forEach((b) => (s = s.replace(` ${b.name.toLowerCase()} `, ' ').replace(` ${b.slug} `, ' ')));
  }
  const STOP = new Set(['in', 'at', 'near', 'a', 'an', 'the', 'car', 'cars', 'with', 'for', 'and', 'or', 'me', 'show', 'find', 'want', 'i', 'rs', '₹', 'में', 'कार', 'गाड़ी', 'lakh', 'lakhs']);
  const remaining = s.split(/\s+/).filter((w) => w && !STOP.has(w)).join(' ');
  return { filters: f, remaining, understood };
}

// ─────────────── PostgreSQL provider ───────────────

async function resolveCentre(q: SearchQuery): Promise<{ lat: number; lng: number; radiusKm: number } | null> {
  if (q.lat !== undefined && q.lng !== undefined) return { lat: q.lat, lng: q.lng, radiusKm: q.radiusKm ?? 50 };
  if (q.pincode) {
    const p = await prisma.pincode.findUnique({ where: { code: q.pincode } });
    if (p) return { lat: p.lat, lng: p.lng, radiusKm: q.radiusKm ?? 25 };
  }
  if (q.city && q.radiusKm) {
    const c = await prisma.city.findUnique({ where: { slug: q.city } });
    if (c) return { lat: c.lat, lng: c.lng, radiusKm: q.radiusKm };
  }
  return null;
}

export function buildWhere(q: SearchQuery, centre: { lat: number; lng: number; radiusKm: number } | null): Prisma.ListingWhereInput {
  const and: Prisma.ListingWhereInput[] = [{ status: 'ACTIVE' }, { OR: [{ dealerId: null }, { dealer: { status: 'VERIFIED' } }] }];
  if (q.type) and.push({ type: q.type });
  if (q.brand?.length) and.push({ variant: { generation: { model: { brand: { slug: { in: q.brand } } } } } });
  if (q.model?.length) and.push({ variant: { generation: { model: { slug: { in: q.model } } } } });
  if (q.bodyType?.length) and.push({ bodyType: { in: q.bodyType as BodyType[] } });
  if (q.fuel?.length) and.push({ fuel: { in: q.fuel as FuelType[] } });
  if (q.transmission?.length) and.push({ transmission: { in: q.transmission as Transmission[] } });
  if (q.sellerType) and.push({ sellerType: q.sellerType });
  if (q.dealer) and.push({ dealer: { slug: q.dealer } });
  if (q.minPrice) and.push({ pricePaise: { gte: rupeesToPaise(q.minPrice) } });
  if (q.maxPrice) and.push({ pricePaise: { lte: rupeesToPaise(q.maxPrice) } });
  if (q.minYear) and.push({ year: { gte: q.minYear } });
  if (q.maxYear) and.push({ year: { lte: q.maxYear } });
  if (q.maxKm !== undefined) and.push({ kmDriven: { lte: q.maxKm } });
  if (q.maxOwners !== undefined) and.push({ ownerCount: { lte: q.maxOwners } });
  if (q.minSeats) and.push({ variant: { seating: { gte: q.minSeats } } });
  if (centre) {
    const dLat = centre.radiusKm / 111;
    const dLng = centre.radiusKm / (111 * Math.cos((centre.lat * Math.PI) / 180));
    and.push({ lat: { gte: centre.lat - dLat, lte: centre.lat + dLat }, lng: { gte: centre.lng - dLng, lte: centre.lng + dLng } });
  } else if (q.city) and.push({ city: { slug: q.city } });
  if (q.q) {
    const terms = q.q.split(/\s+/).filter((t) => t.length > 1).slice(0, 6);
    for (const t of terms) and.push({ OR: [{ title: { contains: t, mode: 'insensitive' } }, { description: { contains: t, mode: 'insensitive' } }] });
  }
  return { AND: and };
}

function orderBy(sort: SearchQuery['sort']): Prisma.ListingOrderByWithRelationInput[] {
  switch (sort) {
    case 'price_asc': return [{ pricePaise: 'asc' }];
    case 'price_desc': return [{ pricePaise: 'desc' }];
    case 'year_desc': return [{ year: 'desc' }, { kmDriven: 'asc' }];
    case 'km_asc': return [{ kmDriven: 'asc' }];
    case 'newest': return [{ publishedAt: 'desc' }];
    default: return [{ featuredUntil: { sort: 'desc', nulls: 'last' } }, { publishedAt: 'desc' }];
  }
}

async function facets(where: Prisma.ListingWhereInput) {
  const [fuel, bodyType, transmission, brand, type] = await Promise.all([
    prisma.listing.groupBy({ by: ['fuel'], where, _count: true }),
    prisma.listing.groupBy({ by: ['bodyType'], where, _count: true }),
    prisma.listing.groupBy({ by: ['transmission'], where, _count: true }),
    prisma.listing.groupBy({ by: ['brandId'], where, _count: true, orderBy: { _count: { brandId: 'desc' } }, take: 30 }),
    prisma.listing.groupBy({ by: ['type'], where, _count: true }),
  ]);
  const brands = await prisma.brand.findMany({ where: { id: { in: brand.map((b) => b.brandId) } }, select: { id: true, slug: true, name: true } });
  return {
    fuel: fuel.map((x) => ({ value: x.fuel, count: x._count })),
    bodyType: bodyType.map((x) => ({ value: x.bodyType, count: x._count })),
    transmission: transmission.map((x) => ({ value: x.transmission, count: x._count })),
    type: type.map((x) => ({ value: x.type, count: x._count })),
    brand: brand.map((x) => {
      const b = brands.find((y) => y.id === x.brandId);
      return { value: b?.slug, label: b?.name, count: x._count };
    }),
  };
}

async function postgresSearch(q: SearchQuery) {
  const centre = await resolveCentre(q);
  const where = buildWhere(q, centre);
  const skip = (q.page - 1) * q.pageSize;

  if (centre) {
    // Bounding box narrows candidates in SQL; exact radius and distance ordering are applied here.
    // (On PostGIS deployments this can be swapped for ST_DWithin on a geography column.)
    const candidates = await prisma.listing.findMany({ where, select: { id: true, lat: true, lng: true, featuredUntil: true, publishedAt: true, pricePaise: true }, take: 5000 });
    const now = new Date();
    const withDist = candidates
      .map((c) => ({ ...c, distanceKm: haversineKm(centre.lat, centre.lng, c.lat, c.lng) }))
      .filter((c) => c.distanceKm <= centre.radiusKm);
    const sorters: Record<string, (a: (typeof withDist)[0], b: (typeof withDist)[0]) => number> = {
      distance: (a, b) => a.distanceKm - b.distanceKm,
      price_asc: (a, b) => Number(a.pricePaise - b.pricePaise),
      price_desc: (a, b) => Number(b.pricePaise - a.pricePaise),
      relevance: (a, b) => Number((b.featuredUntil ?? new Date(0)) > now) - Number((a.featuredUntil ?? new Date(0)) > now) || a.distanceKm - b.distanceKm,
    };
    withDist.sort(sorters[q.sort] ?? sorters.distance!);
    const pageIds = withDist.slice(skip, skip + q.pageSize);
    const rows = await prisma.listing.findMany({ where: { id: { in: pageIds.map((p) => p.id) } }, select: listingCardSelect });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const items = pageIds.filter((p) => byId.has(p.id)).map((p) => ({ ...toCard(byId.get(p.id)!), distanceKm: Math.round(p.distanceKm * 10) / 10 }));
    return { items, total: withDist.length, where };
  }

  const [rows, total] = await Promise.all([
    prisma.listing.findMany({ where, select: listingCardSelect, orderBy: orderBy(q.sort), skip, take: q.pageSize }),
    prisma.listing.count({ where }),
  ]);
  return { items: rows.map(toCard), total, where };
}

// ─────────────── OpenSearch provider ───────────────

let os: OpenSearchClient | null = null;
const osClient = () => (os ??= new OpenSearchClient({ node: env.OPENSEARCH_URL }));

export async function indexListing(listingId: string) {
  if (env.SEARCH_PROVIDER !== 'opensearch') return;
  const l = await prisma.listing.findUnique({
    where: { id: listingId },
    include: { variant: { include: { generation: { include: { model: { include: { brand: true } } } } } }, city: true, dealer: true },
  });
  if (!l || l.status !== 'ACTIVE' || (l.dealer && l.dealer.status !== 'VERIFIED')) {
    await osClient().delete({ index: env.OPENSEARCH_INDEX, id: listingId }).catch(() => undefined);
    return;
  }
  await osClient().index({
    index: env.OPENSEARCH_INDEX,
    id: l.id,
    body: {
      title: l.title,
      description: l.description,
      type: l.type,
      sellerType: l.sellerType,
      brand: l.variant.generation.model.brand.slug,
      model: l.variant.generation.model.slug,
      dealer: l.dealer?.slug,
      bodyType: l.bodyType,
      fuel: l.fuel,
      transmission: l.transmission,
      seating: l.variant.seating,
      price: Number(l.pricePaise) / 100,
      year: l.year,
      km: l.kmDriven,
      owners: l.ownerCount,
      city: l.city.slug,
      location: { lat: l.lat, lon: l.lng },
      featuredUntil: l.featuredUntil,
      publishedAt: l.publishedAt,
    },
  });
}

registerJob('search.index', async ({ listingId }: { listingId: string }) => indexListing(listingId));

async function openSearch(q: SearchQuery) {
  const centre = await resolveCentre(q);
  const filter: object[] = [];
  const terms = (field: string, v?: string[]) => v?.length && filter.push({ terms: { [field]: v } });
  if (q.type) filter.push({ term: { type: q.type } });
  terms('brand', q.brand);
  terms('model', q.model);
  terms('bodyType', q.bodyType);
  terms('fuel', q.fuel);
  terms('transmission', q.transmission);
  if (q.sellerType) filter.push({ term: { sellerType: q.sellerType } });
  if (q.dealer) filter.push({ term: { dealer: q.dealer } });
  if (q.minPrice || q.maxPrice) filter.push({ range: { price: { gte: q.minPrice, lte: q.maxPrice } } });
  if (q.minYear || q.maxYear) filter.push({ range: { year: { gte: q.minYear, lte: q.maxYear } } });
  if (q.maxKm !== undefined) filter.push({ range: { km: { lte: q.maxKm } } });
  if (q.maxOwners !== undefined) filter.push({ range: { owners: { lte: q.maxOwners } } });
  if (q.minSeats) filter.push({ range: { seating: { gte: q.minSeats } } });
  if (centre) filter.push({ geo_distance: { distance: `${centre.radiusKm}km`, location: { lat: centre.lat, lon: centre.lng } } });
  else if (q.city) filter.push({ term: { city: q.city } });
  const sort: object[] = {
    price_asc: [{ price: 'asc' }], price_desc: [{ price: 'desc' }], year_desc: [{ year: 'desc' }], km_asc: [{ km: 'asc' }], newest: [{ publishedAt: 'desc' }],
    distance: centre ? [{ _geo_distance: { location: { lat: centre.lat, lon: centre.lng }, order: 'asc', unit: 'km' } }] : [],
    relevance: [{ _score: 'desc' }, { featuredUntil: { order: 'desc', missing: '_last' } }, { publishedAt: 'desc' }],
  }[q.sort];
  const res = await osClient().search({
    index: env.OPENSEARCH_INDEX,
    body: {
      from: (q.page - 1) * q.pageSize,
      size: q.pageSize,
      query: { bool: { filter, ...(q.q ? { must: [{ multi_match: { query: q.q, fields: ['title^3', 'description'], fuzziness: 'AUTO' } }] } : {}) } },
      sort,
      track_total_hits: true,
    },
  });
  const hits = res.body.hits.hits as Array<{ _id: string }>;
  const total = typeof res.body.hits.total === 'number' ? res.body.hits.total : (res.body.hits.total?.value ?? 0);
  const rows = await prisma.listing.findMany({ where: { id: { in: hits.map((h) => h._id) } }, select: listingCardSelect });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return { items: hits.filter((h) => byId.has(h._id)).map((h) => toCard(byId.get(h._id)!)), total, where: buildWhere(q, centre) };
}

// ─────────────── Entry point ───────────────

export async function searchListings(input: SearchQuery, opts: { facets?: boolean } = {}) {
  let q = { ...input };
  let interpretation: { understood: string[]; remaining: string } | null = null;
  if (q.q && q.smart !== 'false') {
    const parsed = await parseNaturalQuery(q.q);
    if (parsed.understood.length) {
      // explicit filters from the UI win over parsed ones
      q = { ...parsed.filters, ...Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined)), q: parsed.remaining || undefined } as SearchQuery;
      interpretation = { understood: parsed.understood, remaining: parsed.remaining };
    }
  }
  let result;
  if (env.SEARCH_PROVIDER === 'opensearch') {
    try {
      result = await openSearch(q);
    } catch (err) {
      logger.error({ err }, 'OpenSearch query failed; falling back to PostgreSQL');
      result = await postgresSearch(q);
    }
  } else result = await postgresSearch(q);
  return {
    items: result.items,
    total: result.total,
    page: q.page,
    pageSize: q.pageSize,
    totalPages: Math.ceil(result.total / q.pageSize),
    appliedFilters: q,
    interpretation,
    facets: opts.facets ? await facets(result.where) : undefined,
  };
}

/** Content-based recommendations from favourites and recently viewed listings. */
export async function recommendations(userId: string | null, limit = 12) {
  const now = new Date();
  const base = { status: 'ACTIVE' as const, OR: [{ dealerId: null }, { dealer: { status: 'VERIFIED' as const } }] };
  if (userId) {
    const [favs, views] = await Promise.all([
      prisma.favourite.findMany({ where: { userId }, include: { listing: true }, take: 20, orderBy: { createdAt: 'desc' } }),
      prisma.listingView.findMany({ where: { userId }, include: { listing: true }, take: 30, orderBy: { createdAt: 'desc' } }),
    ]);
    const signals = [...favs.map((f) => ({ l: f.listing, w: 3 })), ...views.map((v) => ({ l: v.listing, w: 1 }))];
    if (signals.length) {
      const score = <K extends 'bodyType' | 'fuel' | 'brandId' | 'cityId'>(k: K) => {
        const m = new Map<string, number>();
        signals.forEach((s) => m.set(String(s.l[k]), (m.get(String(s.l[k])) ?? 0) + s.w));
        return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([v]) => v);
      };
      const prices = signals.map((s) => Number(s.l.pricePaise)).sort((a, b) => a - b);
      const median = prices[Math.floor(prices.length / 2)]!;
      const seen = new Set(signals.map((s) => s.l.id));
      const rows = await prisma.listing.findMany({
        where: {
          ...base,
          id: { notIn: [...seen] },
          pricePaise: { gte: BigInt(Math.round(median * 0.7)), lte: BigInt(Math.round(median * 1.3)) },
          OR: [{ bodyType: { in: score('bodyType') as BodyType[] } }, { brandId: { in: score('brandId') } }],
        },
        select: listingCardSelect,
        take: limit * 3,
      });
      const pref = { fuel: score('fuel'), city: score('cityId'), body: score('bodyType'), brand: score('brandId') };
      const ranked = rows
        .map((r) => ({ r, s: (pref.body.includes(r.bodyType) ? 3 : 0) + (pref.fuel.includes(r.fuel) ? 2 : 0) + (pref.city.includes(r.city.id) ? 2 : 0) + (r.featuredUntil && r.featuredUntil > now ? 1 : 0) }))
        .sort((a, b) => b.s - a.s)
        .slice(0, limit)
        .map((x) => ({ ...toCard(x.r), reason: 'Based on cars you viewed' }));
      if (ranked.length >= 4) return ranked;
    }
  }
  const popular = await prisma.listing.findMany({ where: base, select: listingCardSelect, orderBy: [{ featuredUntil: { sort: 'desc', nulls: 'last' } }, { viewCount: 'desc' }], take: limit });
  return popular.map((p) => ({ ...toCard(p), reason: 'Popular right now' }));
}
