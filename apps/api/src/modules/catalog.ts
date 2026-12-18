import { z } from 'zod';
import { BodyType, FuelType, Transmission, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { moduleRouter, idParams, zCsv, zRupees } from '../lib/route.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { slugify, rupeesToPaise } from '../lib/util.js';
import { audit } from '../lib/audit.js';
import { cached, invalidate } from '../lib/redis.js';
import { getSetting } from '../lib/settings.js';

export const catalog = moduleRouter('/catalog', 'Catalogue');
export const geo = moduleRouter('/geo', 'Geography');
export const adminCatalog = moduleRouter('/admin/catalog', 'Admin: catalogue');

// ─────────────── Public catalogue ───────────────

catalog.get('/brands', { summary: 'All active brands with model counts' }, () =>
  cached('catalog:brands', 300, async () => {
    const brands = await prisma.brand.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: { _count: { select: { models: { where: { isActive: true } } } } },
    });
    return brands.map(({ _count, ...b }) => ({ ...b, modelCount: _count.models }));
  }),
);

const modelInclude = {
  brand: { select: { id: true, name: true, slug: true, logoUrl: true } },
  generations: {
    orderBy: { startYear: 'desc' as const },
    include: { variants: { where: { isActive: true }, orderBy: { exShowroomPaise: 'asc' as const } } },
  },
} satisfies Prisma.ModelInclude;

type ModelWithVariants = Prisma.ModelGetPayload<{ include: typeof modelInclude }>;

function summariseModel(m: ModelWithVariants) {
  const current = m.generations.find((g) => g.endYear === null) ?? m.generations[0];
  const variants = current?.variants ?? [];
  const prices = variants.map((v) => v.exShowroomPaise).filter((p): p is bigint => p !== null);
  return {
    id: m.id,
    name: m.name,
    slug: m.slug,
    bodyType: m.bodyType,
    imageUrl: m.imageUrl,
    description: m.description,
    brand: m.brand,
    priceMinPaise: prices.length ? prices.reduce((a, b) => (a < b ? a : b)) : null,
    priceMaxPaise: prices.length ? prices.reduce((a, b) => (a > b ? a : b)) : null,
    fuels: [...new Set(variants.map((v) => v.fuel))],
    transmissions: [...new Set(variants.map((v) => v.transmission))],
    seating: [...new Set(variants.map((v) => v.seating))],
    variantCount: variants.length,
  };
}

catalog.get(
  '/models',
  {
    summary: 'Browse new-car models',
    query: z.object({
      brand: z.string().optional(),
      bodyType: zCsv,
      fuel: zCsv,
      transmission: zCsv,
      minPrice: zRupees.optional(),
      maxPrice: zRupees.optional(),
      q: z.string().max(100).optional(),
      sort: z.enum(['popular', 'price_asc', 'price_desc', 'name']).default('popular'),
    }),
  },
  async ({ query }) => {
    const models = await prisma.model.findMany({
      where: {
        isActive: true,
        ...(query.brand ? { brand: { slug: query.brand } } : {}),
        ...(query.bodyType?.length ? { bodyType: { in: query.bodyType as BodyType[] } } : {}),
        ...(query.q ? { OR: [{ name: { contains: query.q, mode: 'insensitive' } }, { brand: { name: { contains: query.q, mode: 'insensitive' } } }] } : {}),
      },
      include: modelInclude,
    });
    let list = models.map(summariseModel);
    if (query.fuel?.length) list = list.filter((m) => m.fuels.some((f) => query.fuel!.includes(f)));
    if (query.transmission?.length) list = list.filter((m) => m.transmissions.some((t) => query.transmission!.includes(t)));
    if (query.minPrice) list = list.filter((m) => m.priceMaxPaise !== null && m.priceMaxPaise >= rupeesToPaise(query.minPrice!));
    if (query.maxPrice) list = list.filter((m) => m.priceMinPaise !== null && m.priceMinPaise <= rupeesToPaise(query.maxPrice!));
    const n = (v: bigint | null) => (v === null ? Number.MAX_SAFE_INTEGER : Number(v));
    if (query.sort === 'price_asc') list.sort((a, b) => n(a.priceMinPaise) - n(b.priceMinPaise));
    if (query.sort === 'price_desc') list.sort((a, b) => n(b.priceMinPaise) - n(a.priceMinPaise));
    if (query.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    return { items: list, total: list.length };
  },
);

catalog.get(
  '/models/:brand/:model',
  { summary: 'Model detail with generations, variants, ratings and offers', params: z.object({ brand: z.string(), model: z.string() }) },
  async ({ params }) => {
    const m = await prisma.model.findFirst({ where: { slug: params.model, brand: { slug: params.brand }, isActive: true }, include: modelInclude });
    if (!m) throw notFound('Model');
    const [rating, offers, usedCount] = await Promise.all([
      prisma.modelReview.aggregate({ where: { modelId: m.id, status: 'PUBLISHED' }, _avg: { rating: true }, _count: true }),
      prisma.dealerOffer.findMany({
        where: { modelId: m.id, isActive: true, validTo: { gte: new Date() }, validFrom: { lte: new Date() }, dealer: { status: 'VERIFIED' } },
        include: { dealer: { select: { displayName: true, slug: true } } },
        orderBy: { discountPaise: 'desc' },
        take: 10,
      }),
      prisma.listing.count({ where: { status: 'ACTIVE', type: 'USED', variant: { generation: { modelId: m.id } } } }),
    ]);
    return {
      ...summariseModel(m),
      generations: m.generations,
      rating: { average: rating._avg.rating ?? null, count: rating._count },
      offers,
      usedListingCount: usedCount,
    };
  },
);

catalog.get('/variants/:id', { summary: 'Variant with full specification sheet', params: idParams }, async ({ params }) => {
  const v = await prisma.variant.findUnique({
    where: { id: params.id },
    include: { generation: { include: { model: { include: { brand: true } } } } },
  });
  if (!v) throw notFound('Variant');
  return v;
});

catalog.get(
  '/compare',
  { summary: 'Compare variants side by side (default limit 4)', query: z.object({ variantIds: zCsv }) },
  async ({ query }) => {
    const ids = query.variantIds ?? [];
    const max = await getSetting('compare.maxVehicles');
    if (ids.length < 2) throw badRequest('Select at least two vehicles to compare');
    if (ids.length > max) throw badRequest(`You can compare up to ${max} vehicles`);
    const variants = await prisma.variant.findMany({
      where: { id: { in: ids } },
      include: { generation: { include: { model: { include: { brand: true } } } } },
    });
    return buildComparison(variants.map((v) => ({ id: v.id, title: `${v.generation.model.brand.name} ${v.generation.model.name} ${v.name}`, imageUrl: v.generation.model.imageUrl, pricePaise: v.exShowroomPaise, priceLabel: 'Ex-showroom', variant: v })));
  },
);

type CompareItem = {
  id: string;
  title: string;
  imageUrl: string | null;
  pricePaise: bigint | null;
  priceLabel: string;
  variant: { fuel: string; transmission: string; engineCc: number | null; powerBhp: number | null; torqueNm: number | null; seating: number; mileageKmpl: number | null; rangeKm: number | null; batteryKwh: number | null; specs: Prisma.JsonValue; features: string[] };
  extra?: Record<string, string | number | null>;
};

/** Builds a row-oriented comparison matrix with a `differs` flag per row. */
export function buildComparison(items: CompareItem[]) {
  const rows: Array<{ group: string; label: string; values: Array<string | number | null>; differs: boolean }> = [];
  const add = (group: string, label: string, values: Array<string | number | null>) =>
    rows.push({ group, label, values, differs: new Set(values.map(String)).size > 1 });
  add('Overview', items[0]?.priceLabel ?? 'Price', items.map((i) => (i.pricePaise === null ? null : Number(i.pricePaise))));
  if (items.some((i) => i.extra)) {
    const keys = [...new Set(items.flatMap((i) => Object.keys(i.extra ?? {})))];
    keys.forEach((k) => add('Overview', k, items.map((i) => i.extra?.[k] ?? null)));
  }
  add('Engine & transmission', 'Fuel', items.map((i) => i.variant.fuel));
  add('Engine & transmission', 'Transmission', items.map((i) => i.variant.transmission));
  add('Engine & transmission', 'Engine (cc)', items.map((i) => i.variant.engineCc));
  add('Engine & transmission', 'Battery (kWh)', items.map((i) => i.variant.batteryKwh));
  add('Engine & transmission', 'Power (bhp)', items.map((i) => i.variant.powerBhp));
  add('Engine & transmission', 'Torque (Nm)', items.map((i) => i.variant.torqueNm));
  add('Efficiency', 'Mileage (km/l)', items.map((i) => i.variant.mileageKmpl));
  add('Efficiency', 'Range (km)', items.map((i) => i.variant.rangeKm));
  add('Capacity', 'Seating', items.map((i) => i.variant.seating));
  const specGroups = new Map<string, Set<string>>();
  for (const i of items) {
    const specs = (i.variant.specs ?? {}) as Record<string, Record<string, unknown>>;
    for (const [g, kv] of Object.entries(specs)) {
      if (!specGroups.has(g)) specGroups.set(g, new Set());
      Object.keys(kv ?? {}).forEach((k) => specGroups.get(g)!.add(k));
    }
  }
  for (const [g, keys] of specGroups)
    for (const k of keys)
      add(g, k, items.map((i) => {
        const v = ((i.variant.specs ?? {}) as Record<string, Record<string, unknown>>)[g]?.[k];
        return v === undefined || v === null ? null : (v as string | number);
      }));
  const allFeatures = [...new Set(items.flatMap((i) => i.variant.features))].sort();
  allFeatures.forEach((f) => add('Features', f, items.map((i) => (i.variant.features.includes(f) ? 'Yes' : 'No'))));
  return {
    vehicles: items.map((i) => ({ id: i.id, title: i.title, imageUrl: i.imageUrl, pricePaise: i.pricePaise })),
    rows: rows.filter((r) => r.values.some((v) => v !== null)),
  };
}

// ─────────────── Geography ───────────────

geo.get('/states', { summary: 'States and union territories' }, () => cached('geo:states', 3600, () => prisma.state.findMany({ orderBy: { name: 'asc' } })));

geo.get(
  '/cities',
  { summary: 'Search cities', query: z.object({ q: z.string().max(60).optional(), popular: z.enum(['true', 'false']).optional() }) },
  ({ query }) =>
    prisma.city.findMany({
      where: {
        ...(query.q ? { OR: [{ name: { startsWith: query.q, mode: 'insensitive' } }, { nameHi: { startsWith: query.q } }] } : {}),
        ...(query.popular === 'true' ? { isPopular: true } : {}),
      },
      orderBy: [{ isPopular: 'desc' }, { name: 'asc' }],
      take: 50,
    }),
);

geo.get('/cities/:slug', { summary: 'City by slug', params: z.object({ slug: z.string() }) }, async ({ params }) => {
  const c = await prisma.city.findUnique({ where: { slug: params.slug }, include: { state: true } });
  if (!c) throw notFound('City');
  return c;
});

geo.get('/pincodes/:code', { summary: 'Resolve a PIN code to a city and coordinates', params: z.object({ code: z.string().regex(/^\d{6}$/) }) }, async ({ params }) => {
  const p = await prisma.pincode.findUnique({ where: { code: params.code }, include: { city: true } });
  if (!p) throw notFound('PIN code');
  return p;
});

// ─────────────── Admin catalogue management ───────────────

const brandBody = z.object({
  name: z.string().min(1).max(60),
  logoUrl: z.url().optional().nullable(),
  country: z.string().max(60).optional().nullable(),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
});

adminCatalog.post('/brands', { summary: 'Create brand', permission: 'catalog.write', body: brandBody, status: 201 }, async ({ body, me, meta }) => {
  const brand = await prisma.brand.create({ data: { ...body, slug: slugify(body.name) } }).catch(() => {
    throw conflict('A brand with this name already exists');
  });
  await audit({ actorId: me.id, action: 'catalog.brand_create', entityType: 'Brand', entityId: brand.id, after: brand, ip: meta.ip });
  await invalidate('catalog:*');
  return brand;
});

adminCatalog.patch('/brands/:id', { summary: 'Update brand', permission: 'catalog.write', params: idParams, body: brandBody.partial() }, async ({ params, body, me, meta }) => {
  const before = await prisma.brand.findUnique({ where: { id: params.id } });
  if (!before) throw notFound('Brand');
  const brand = await prisma.brand.update({ where: { id: params.id }, data: { ...body, ...(body.name ? { slug: slugify(body.name) } : {}) } });
  await audit({ actorId: me.id, action: 'catalog.brand_update', entityType: 'Brand', entityId: brand.id, before, after: brand, ip: meta.ip });
  await invalidate('catalog:*');
  return brand;
});

const modelBody = z.object({
  brandId: z.uuid(),
  name: z.string().min(1).max(80),
  bodyType: z.enum(BodyType),
  description: z.string().max(5000).optional().nullable(),
  imageUrl: z.url().optional().nullable(),
  isActive: z.boolean().default(true),
});

adminCatalog.get('/brands', { summary: 'All brands (including inactive)', permission: 'catalog.write' }, () =>
  prisma.brand.findMany({ include: { _count: { select: { models: true } } }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
);

adminCatalog.get('/variants', { summary: 'Variants of a generation (including inactive)', permission: 'catalog.write', query: z.object({ generationId: z.uuid() }) }, ({ query }) =>
  prisma.variant.findMany({ where: { generationId: query.generationId }, orderBy: { name: 'asc' } }),
);

adminCatalog.get('/models', { summary: 'All models (including inactive)', permission: 'catalog.write', query: z.object({ brandId: z.uuid().optional() }) }, ({ query }) =>
  prisma.model.findMany({
    where: query.brandId ? { brandId: query.brandId } : {},
    include: { brand: true, generations: { include: { _count: { select: { variants: true } } } } },
    orderBy: [{ brand: { name: 'asc' } }, { name: 'asc' }],
  }),
);

adminCatalog.post('/models', { summary: 'Create model', permission: 'catalog.write', body: modelBody, status: 201 }, async ({ body, me, meta }) => {
  const model = await prisma.model.create({ data: { ...body, slug: slugify(body.name) } }).catch(() => {
    throw conflict('This brand already has a model with this name');
  });
  await audit({ actorId: me.id, action: 'catalog.model_create', entityType: 'Model', entityId: model.id, after: model, ip: meta.ip });
  await invalidate('catalog:*');
  return model;
});

adminCatalog.patch('/models/:id', { summary: 'Update model', permission: 'catalog.write', params: idParams, body: modelBody.partial() }, async ({ params, body, me, meta }) => {
  const before = await prisma.model.findUnique({ where: { id: params.id } });
  if (!before) throw notFound('Model');
  const model = await prisma.model.update({ where: { id: params.id }, data: { ...body, ...(body.name ? { slug: slugify(body.name) } : {}) } });
  await audit({ actorId: me.id, action: 'catalog.model_update', entityType: 'Model', entityId: model.id, before, after: model, ip: meta.ip });
  return model;
});

const genBody = z.object({ modelId: z.uuid(), name: z.string().min(1).max(80), startYear: z.number().int().min(1950).max(2100), endYear: z.number().int().min(1950).max(2100).nullable().optional() });
adminCatalog.post('/generations', { summary: 'Create generation', permission: 'catalog.write', body: genBody, status: 201 }, async ({ body, me, meta }) => {
  const g = await prisma.generation.create({ data: body });
  await audit({ actorId: me.id, action: 'catalog.generation_create', entityType: 'Generation', entityId: g.id, after: g, ip: meta.ip });
  return g;
});
adminCatalog.patch('/generations/:id', { summary: 'Update generation', permission: 'catalog.write', params: idParams, body: genBody.partial() }, async ({ params, body, me, meta }) => {
  const g = await prisma.generation.update({ where: { id: params.id }, data: body });
  await audit({ actorId: me.id, action: 'catalog.generation_update', entityType: 'Generation', entityId: g.id, after: g, ip: meta.ip });
  return g;
});

const variantBody = z.object({
  generationId: z.uuid(),
  name: z.string().min(1).max(80),
  fuel: z.enum(FuelType),
  transmission: z.enum(Transmission),
  engineCc: z.number().int().positive().nullable().optional(),
  batteryKwh: z.number().positive().nullable().optional(),
  powerBhp: z.number().positive().nullable().optional(),
  torqueNm: z.number().positive().nullable().optional(),
  seating: z.number().int().min(1).max(15),
  mileageKmpl: z.number().positive().nullable().optional(),
  rangeKm: z.number().int().positive().nullable().optional(),
  exShowroom: zRupees.nullable().optional(),
  specs: z.record(z.string(), z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))).default({}),
  features: z.array(z.string().max(80)).max(200).default([]),
  isActive: z.boolean().default(true),
});

function variantData(b: Partial<z.infer<typeof variantBody>>) {
  const { exShowroom, ...rest } = b;
  return { ...rest, ...(exShowroom !== undefined ? { exShowroomPaise: exShowroom === null ? null : rupeesToPaise(exShowroom) } : {}), ...(b.name ? { slug: slugify(b.name) } : {}) };
}

adminCatalog.post('/variants', { summary: 'Create variant', permission: 'catalog.write', body: variantBody, status: 201 }, async ({ body, me, meta }) => {
  const v = await prisma.variant.create({ data: variantData(body) as Prisma.VariantUncheckedCreateInput });
  await audit({ actorId: me.id, action: 'catalog.variant_create', entityType: 'Variant', entityId: v.id, after: v, ip: meta.ip });
  await invalidate('catalog:*');
  return v;
});

adminCatalog.patch('/variants/:id', { summary: 'Update variant', permission: 'catalog.write', params: idParams, body: variantBody.partial() }, async ({ params, body, me, meta }) => {
  const before = await prisma.variant.findUnique({ where: { id: params.id } });
  if (!before) throw notFound('Variant');
  const v = await prisma.variant.update({ where: { id: params.id }, data: variantData(body) });
  await audit({ actorId: me.id, action: 'catalog.variant_update', entityType: 'Variant', entityId: v.id, before, after: v, ip: meta.ip });
  await invalidate('catalog:*');
  return v;
});

adminCatalog.post(
  '/cities',
  {
    summary: 'Create city',
    permission: 'catalog.write',
    status: 201,
    body: z.object({ name: z.string().min(2), nameHi: z.string().optional(), stateCode: z.string().length(2), lat: z.number(), lng: z.number(), isPopular: z.boolean().default(false) }),
  },
  async ({ body, me, meta }) => {
    const c = await prisma.city.create({ data: { ...body, slug: slugify(body.name) } });
    await audit({ actorId: me.id, action: 'geo.city_create', entityType: 'City', entityId: c.id, after: c, ip: meta.ip });
    return c;
  },
);

adminCatalog.patch(
  '/cities/:id',
  {
    summary: 'Update city',
    permission: 'catalog.write',
    params: idParams,
    body: z.object({ name: z.string().min(2).optional(), nameHi: z.string().nullable().optional(), stateCode: z.string().length(2).optional(), lat: z.number().optional(), lng: z.number().optional(), isPopular: z.boolean().optional() }),
  },
  async ({ params, body, me, meta }) => {
    const before = await prisma.city.findUnique({ where: { id: params.id } });
    if (!before) throw notFound('City');
    const c = await prisma.city.update({ where: { id: params.id }, data: body });
    await audit({ actorId: me.id, action: 'catalog.city_update', entityType: 'City', entityId: c.id, before, after: c, ip: meta.ip });
    return c;
  },
);

adminCatalog.post(
  '/pincodes',
  {
    summary: 'Create or update a PIN code',
    permission: 'catalog.write',
    body: z.object({ code: z.string().regex(/^\d{6}$/), cityId: z.uuid(), area: z.string().optional(), lat: z.number(), lng: z.number() }),
  },
  ({ body }) => prisma.pincode.upsert({ where: { code: body.code }, update: body, create: body }),
);
