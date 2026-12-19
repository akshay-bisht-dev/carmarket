import { z } from 'zod';
import type { PriceKind } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { moduleRouter, idParams, zRupees } from '../lib/route.js';
import { badRequest, notFound } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import { rupeesToPaise } from '../lib/util.js';

export const pricing = moduleRouter('/pricing', 'Pricing & finance tools');
export const adminPricing = moduleRouter('/admin/pricing', 'Admin: pricing');

interface Component { label: string; amountPaise: bigint; kind: PriceKind; note?: string }

/** Latest effective city price, or the national reference (marked as an estimate). */
export async function exShowroom(variantId: string, cityId: string) {
  const now = new Date();
  const row = await prisma.cityPrice.findFirst({
    where: { variantId, cityId, effectiveFrom: { lte: now }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] },
    orderBy: { effectiveFrom: 'desc' },
  });
  if (row) return { amountPaise: row.exShowroomPaise, kind: row.kind, source: row.source ?? 'City price list', effectiveFrom: row.effectiveFrom };
  const v = await prisma.variant.findUnique({ where: { id: variantId } });
  if (!v?.exShowroomPaise) return null;
  return { amountPaise: v.exShowroomPaise, kind: 'ESTIMATE' as PriceKind, source: 'National reference price', effectiveFrom: null };
}

export async function onRoadPrice(variantId: string, cityId: string) {
  const [variant, city] = await Promise.all([
    prisma.variant.findUnique({ where: { id: variantId }, include: { generation: { include: { model: { include: { brand: true } } } } } }),
    prisma.city.findUnique({ where: { id: cityId }, include: { state: true } }),
  ]);
  if (!variant) throw notFound('Variant');
  if (!city) throw notFound('City');
  const ex = await exShowroom(variantId, cityId);
  if (!ex) throw badRequest('Price not available for this variant');
  const p = ex.amountPaise;

  const rules = await prisma.roadTaxRule.findMany({ where: { stateCode: city.stateCode } });
  const rule = rules
    .filter((r) => (r.fuel === null || r.fuel === variant.fuel) && p >= r.minPricePaise && (r.maxPricePaise === null || p <= r.maxPricePaise))
    .sort((a, b) => Number(b.fuel !== null) - Number(a.fuel !== null))[0];
  const pct = (bp: number) => (p * BigInt(Math.round(bp * 100))) / 10_000n;

  const components: Component[] = [{ label: 'Ex-showroom price', amountPaise: p, kind: ex.kind, note: ex.source }];
  components.push(
    rule
      ? { label: `Road tax (${rule.ratePercent}%)`, amountPaise: pct(rule.ratePercent), kind: 'VERIFIED', note: `${city.state.name} rates` }
      : { label: 'Road tax (approx. 10%)', amountPaise: pct(10), kind: 'ESTIMATE', note: 'State rate not configured' },
  );
  components.push({ label: 'Registration & other RTO charges', amountPaise: rule?.flatFeePaise ?? 600_000n, kind: rule ? 'VERIFIED' : 'ESTIMATE' });
  components.push({ label: 'Insurance (1-yr OD + 3-yr TP)', amountPaise: pct(3.2), kind: 'ESTIMATE', note: 'Indicative; varies by insurer' });
  if (p > 1_000_000_00n) components.push({ label: 'TCS (1%)', amountPaise: pct(1), kind: 'VERIFIED', note: 'Adjustable against income tax' });
  components.push({ label: 'FASTag', amountPaise: 60_000n, kind: 'ESTIMATE' });

  const total = components.reduce((s, c) => s + c.amountPaise, 0n);
  const offers = await prisma.dealerOffer.findMany({
    where: {
      isActive: true,
      validFrom: { lte: new Date() },
      validTo: { gte: new Date() },
      OR: [{ variantId }, { modelId: variant.generation.modelId, variantId: null }],
      dealer: { status: 'VERIFIED', branches: { some: { cityId } } },
    },
    include: { dealer: { select: { displayName: true, slug: true } } },
    orderBy: { discountPaise: 'desc' },
    take: 5,
  });
  return {
    variant: { id: variant.id, name: variant.name, model: variant.generation.model.name, brand: variant.generation.model.brand.name, fuel: variant.fuel },
    city: { id: city.id, name: city.name, state: city.state.name },
    components,
    totalPaise: total,
    kind: components.every((c) => c.kind === 'VERIFIED') ? 'VERIFIED' : 'ESTIMATE',
    disclaimer: 'On-road price is indicative. Items marked "estimate" can vary; confirm the final price with the dealer.',
    offers,
  };
}

pricing.get('/on-road', { summary: 'On-road price breakdown (verified vs estimated components)', query: z.object({ variantId: z.uuid(), cityId: z.uuid() }) }, ({ query }) =>
  onRoadPrice(query.variantId, query.cityId),
);

pricing.get(
  '/history',
  { summary: 'City price history for a variant', query: z.object({ variantId: z.uuid(), cityId: z.uuid() }) },
  ({ query }) => prisma.cityPrice.findMany({ where: { variantId: query.variantId, cityId: query.cityId }, orderBy: { effectiveFrom: 'asc' }, select: { exShowroomPaise: true, kind: true, effectiveFrom: true, effectiveTo: true, source: true } }),
);

export function emi(principalPaise: number, annualRatePct: number, months: number) {
  const r = annualRatePct / 12 / 100;
  const e = r === 0 ? principalPaise / months : (principalPaise * r * (1 + r) ** months) / ((1 + r) ** months - 1);
  const total = e * months;
  return { emiPaise: Math.round(e), totalPayablePaise: Math.round(total), totalInterestPaise: Math.round(total - principalPaise) };
}

pricing.get(
  '/emi',
  {
    summary: 'EMI calculator',
    query: z.object({
      price: zRupees,
      downPayment: z.coerce.number().min(0).default(0),
      rate: z.coerce.number().min(0).max(40).default(9.5),
      tenureMonths: z.coerce.number().int().min(6).max(96).default(60),
    }),
  },
  ({ query }) => {
    const principal = Math.max(0, (query.price - query.downPayment) * 100);
    if (principal <= 0) throw badRequest('Down payment must be less than the price');
    const result = emi(principal, query.rate, query.tenureMonths);
    const schedule = [];
    let balance = principal;
    const r = query.rate / 12 / 100;
    for (let year = 1; year <= Math.ceil(query.tenureMonths / 12); year++) {
      let interest = 0, principalPaid = 0;
      for (let m = 0; m < 12 && balance > 0.5; m++) {
        const i = balance * r;
        interest += i;
        principalPaid += result.emiPaise - i;
        balance -= result.emiPaise - i;
      }
      schedule.push({ year, principalPaise: Math.round(principalPaid), interestPaise: Math.round(interest), balancePaise: Math.max(0, Math.round(balance)) });
    }
    return { principalPaise: principal, ...result, rate: query.rate, tenureMonths: query.tenureMonths, schedule };
  },
);

pricing.get(
  '/loan-eligibility',
  {
    summary: 'Indicative loan eligibility (FOIR-based)',
    query: z.object({
      monthlyIncome: zRupees,
      existingEmi: z.coerce.number().min(0).default(0),
      rate: z.coerce.number().min(0).max(40).default(9.5),
      tenureMonths: z.coerce.number().int().min(12).max(96).default(60),
      employment: z.enum(['SALARIED', 'SELF_EMPLOYED']).default('SALARIED'),
    }),
  },
  ({ query }) => {
    const foir = query.employment === 'SALARIED' ? 0.5 : 0.45;
    const maxEmi = Math.max(0, query.monthlyIncome * foir - query.existingEmi);
    const r = query.rate / 12 / 100;
    const n = query.tenureMonths;
    const maxLoan = r === 0 ? maxEmi * n : (maxEmi * ((1 + r) ** n - 1)) / (r * (1 + r) ** n);
    return {
      maxEmiPaise: Math.round(maxEmi * 100),
      maxLoanPaise: Math.round(maxLoan * 100),
      foirPercent: foir * 100,
      kind: 'ESTIMATE',
      disclaimer: 'Indicative only. Final eligibility depends on the lender’s credit assessment.',
    };
  },
);

const DEPRECIATION = [0.15, 0.2, 0.3, 0.4, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8, 0.85];
const CONDITION = { EXCELLENT: 0.05, GOOD: 0, FAIR: -0.08, POOR: -0.18 } as const;

export interface ValuationInput { variantId: string; year: number; kmDriven: number; ownerCount: number; cityId?: string | null; condition?: keyof typeof CONDITION; excludeListingId?: string }

/**
 * Used-car value estimate: a depreciation model from the new-car price, blended with live comparable
 * listings when there are at least 3. Returns null when the variant has no reference price.
 * Shared by the valuation tool and fraud checks (price anomaly detection).
 */
export async function estimateUsedValue(input: ValuationInput) {
  const variant = await prisma.variant.findUnique({ where: { id: input.variantId }, include: { generation: true } });
  if (!variant) throw notFound('Variant');
  const ref = input.cityId ? await exShowroom(variant.id, input.cityId) : null;
  const newPrice = Number(ref?.amountPaise ?? variant.exShowroomPaise ?? 0n);
  if (!newPrice) return null;
  const age = Math.max(0, new Date().getFullYear() - input.year);
  let factor = 1 - (DEPRECIATION[Math.min(age, DEPRECIATION.length - 1)] ?? 0.85);
  const expectedKm = Math.max(1, age) * 12_000;
  const kmDelta = (input.kmDriven - expectedKm) / 10_000;
  factor += kmDelta > 0 ? -0.02 * kmDelta : Math.min(0.05, -0.01 * kmDelta);
  factor -= 0.04 * (Math.max(1, input.ownerCount) - 1);
  factor += CONDITION[input.condition ?? 'GOOD'];
  factor = Math.max(0.08, factor);
  let estimate = newPrice * factor;

  const comps = await prisma.listing.findMany({
    where: {
      status: 'ACTIVE',
      type: 'USED',
      variant: { generation: { modelId: variant.generation.modelId } },
      year: { gte: input.year - 1, lte: input.year + 1 },
      ...(input.excludeListingId ? { id: { not: input.excludeListingId } } : {}),
    },
    select: { pricePaise: true },
    take: 200,
  });
  let method = 'Depreciation model';
  if (comps.length >= 3) {
    const sorted = comps.map((c) => Number(c.pricePaise)).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)]!;
    estimate = 0.5 * estimate + 0.5 * median * 0.95; // asking prices run above transaction prices
    method = `Depreciation model blended with ${comps.length} live listings`;
  }
  return { estimatePaise: estimate, method, comparables: comps.length };
}

pricing.post(
  '/valuation',
  {
    summary: 'Used-car valuation estimate',
    rateLimit: { max: 30, windowSec: 600 },
    body: z.object({
      variantId: z.uuid(),
      year: z.number().int().min(1990).max(new Date().getFullYear()),
      kmDriven: z.number().int().min(0).max(1_000_000),
      ownerCount: z.number().int().min(1).max(8).default(1),
      cityId: z.uuid().optional(),
      condition: z.enum(['EXCELLENT', 'GOOD', 'FAIR', 'POOR']).default('GOOD'),
    }),
  },
  async ({ body }) => {
    const v = await estimateUsedValue(body);
    if (!v) throw badRequest('Valuation is not available for this variant');
    const round = (x: number) => Math.round(x / 100_00) * 100_00; // nearest ₹100
    return {
      lowPaise: round(v.estimatePaise * 0.93),
      fairPaise: round(v.estimatePaise),
      highPaise: round(v.estimatePaise * 1.07),
      kind: 'ESTIMATE',
      method: v.method,
      disclaimer: 'This is an automated estimate, not an offer. Actual price depends on inspection.',
    };
  },
);

// ─────────────── Admin ───────────────

adminPricing.post(
  '/city-prices',
  {
    summary: 'Publish a city price (closes the previous effective price, keeping history)',
    permission: 'pricing.write',
    status: 201,
    body: z.object({
      variantId: z.uuid(),
      cityId: z.uuid(),
      exShowroom: zRupees,
      kind: z.enum(['VERIFIED', 'ESTIMATE']),
      source: z.string().max(120).optional(),
      effectiveFrom: z.coerce.date().optional(),
    }),
  },
  async ({ body, me }) => {
    const from = body.effectiveFrom ?? new Date();
    const row = await prisma.$transaction(async (tx) => {
      await tx.cityPrice.updateMany({ where: { variantId: body.variantId, cityId: body.cityId, effectiveTo: null, effectiveFrom: { lt: from } }, data: { effectiveTo: from } });
      return tx.cityPrice.create({ data: { variantId: body.variantId, cityId: body.cityId, exShowroomPaise: rupeesToPaise(body.exShowroom), kind: body.kind, source: body.source, effectiveFrom: from, createdById: me.id } });
    });
    await audit({ actorId: me.id, action: 'pricing.city_price', entityType: 'CityPrice', entityId: row.id, after: row });
    return row;
  },
);

adminPricing.get('/city-prices', { summary: 'City prices for a variant', permission: 'pricing.write', query: z.object({ variantId: z.uuid() }) }, ({ query }) =>
  prisma.cityPrice.findMany({ where: { variantId: query.variantId }, include: { city: { select: { name: true } } }, orderBy: [{ cityId: 'asc' }, { effectiveFrom: 'desc' }] }),
);

adminPricing.get('/road-tax', { summary: 'Road tax rules', permission: 'pricing.write', query: z.object({ stateCode: z.string().length(2).optional() }) }, ({ query }) =>
  prisma.roadTaxRule.findMany({ where: query.stateCode ? { stateCode: query.stateCode } : {}, orderBy: [{ stateCode: 'asc' }, { minPricePaise: 'asc' }] }),
);

const taxBody = z.object({
  stateCode: z.string().length(2),
  fuel: z.enum(['PETROL', 'DIESEL', 'CNG', 'ELECTRIC', 'HYBRID', 'LPG']).nullable().optional(),
  minPrice: z.number().min(0).default(0),
  maxPrice: z.number().positive().nullable().optional(),
  ratePercent: z.number().min(0).max(50),
  flatFee: z.number().min(0).default(0),
});
const taxData = (b: Partial<z.infer<typeof taxBody>>) => ({
  ...(b.stateCode ? { stateCode: b.stateCode } : {}),
  ...(b.fuel !== undefined ? { fuel: b.fuel } : {}),
  ...(b.minPrice !== undefined ? { minPricePaise: rupeesToPaise(b.minPrice) } : {}),
  ...(b.maxPrice !== undefined ? { maxPricePaise: b.maxPrice === null ? null : rupeesToPaise(b.maxPrice) } : {}),
  ...(b.ratePercent !== undefined ? { ratePercent: b.ratePercent } : {}),
  ...(b.flatFee !== undefined ? { flatFeePaise: rupeesToPaise(b.flatFee) } : {}),
});

adminPricing.post('/road-tax', { summary: 'Add a road tax rule', permission: 'pricing.write', body: taxBody, status: 201 }, async ({ body, me }) => {
  const r = await prisma.roadTaxRule.create({ data: taxData(body) as never });
  await audit({ actorId: me.id, action: 'pricing.tax_rule_create', entityType: 'RoadTaxRule', entityId: r.id, after: r });
  return r;
});

adminPricing.patch('/road-tax/:id', { summary: 'Update a road tax rule', permission: 'pricing.write', params: idParams, body: taxBody.partial() }, async ({ params, body, me }) => {
  const r = await prisma.roadTaxRule.update({ where: { id: params.id }, data: taxData(body) });
  await audit({ actorId: me.id, action: 'pricing.tax_rule_update', entityType: 'RoadTaxRule', entityId: r.id, after: r });
  return r;
});
