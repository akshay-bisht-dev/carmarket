import { z } from 'zod';
import type { Listing, Prisma, RiskSignal } from '@prisma/client';
import { prisma, type StoredListing } from '../lib/prisma.js';
import { moduleRouter, idParams, pageQuery, paginate, paged } from '../lib/route.js';
import { conflict, notFound } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import { getSetting } from '../lib/settings.js';
import { logger } from '../lib/logger.js';
import { estimateUsedValue } from './pricing.js';

/**
 * Fraud monitoring. Listings are assessed when they are submitted (and when a live listing's price or
 * registration changes); customers are assessed when they send enquiries. Each suspicious signal becomes
 * a RiskFlag that staff review. Open flags on a listing add up to its risk score (0–100); a score at or
 * above `fraud.holdScore` stops automatic approval so a person looks at it first.
 */

/** Points each signal adds. Duplicates across different sellers are the strongest indicator of a scam. */
export const SIGNAL_SCORES = {
  DUPLICATE_OTHER_SELLER: 60,
  DUPLICATE_SAME_SELLER: 20,
  PRICE_FAR_BELOW: 50,
  PRICE_BELOW: 35,
  NEW_ACCOUNT: 15,
  LISTING_VELOCITY: 25,
  ENQUIRY_VELOCITY: 30,
} as const;

interface Raised { signal: RiskSignal; score: number; details: Prisma.InputJsonObject }

const LIVE: Listing['status'][] = ['ACTIVE', 'PENDING_APPROVAL'];

async function duplicateSignal(listing: StoredListing, hash: string | null, field: 'registrationHash' | 'vinHash', signal: RiskSignal): Promise<Raised | null> {
  if (!hash) return null;
  const others = await prisma.listing.findMany({
    where: { [field]: hash, id: { not: listing.id }, status: { in: LIVE } },
    select: { id: true, title: true, status: true, dealerId: true, sellerUserId: true },
    take: 10,
  });
  if (!others.length) return null;
  const sameOwner = (o: (typeof others)[number]) => (listing.dealerId ? o.dealerId === listing.dealerId : o.sellerUserId === listing.sellerUserId);
  const otherSeller = others.some((o) => !sameOwner(o));
  return {
    signal,
    score: otherSeller ? SIGNAL_SCORES.DUPLICATE_OTHER_SELLER : SIGNAL_SCORES.DUPLICATE_SAME_SELLER,
    details: {
      reason: otherSeller ? 'The same vehicle is listed by another seller' : 'This seller already lists the same vehicle',
      otherSeller,
      listings: others.map((o) => ({ id: o.id, title: o.title, status: o.status })),
    },
  };
}

async function priceSignal(listing: StoredListing): Promise<Raised | null> {
  if (listing.type !== 'USED') return null;
  const est = await estimateUsedValue({
    variantId: listing.variantId,
    year: listing.year,
    kmDriven: listing.kmDriven,
    ownerCount: listing.ownerCount,
    cityId: listing.cityId,
    excludeListingId: listing.id,
  }).catch(() => null);
  if (!est?.estimatePaise) return null;
  const ratioLimit = await getSetting('fraud.priceAnomalyRatio');
  const ratio = Number(listing.pricePaise) / est.estimatePaise;
  if (ratio >= ratioLimit) return null;
  return {
    signal: 'PRICE_ANOMALY',
    score: ratio < ratioLimit / 2 ? SIGNAL_SCORES.PRICE_FAR_BELOW : SIGNAL_SCORES.PRICE_BELOW,
    details: {
      reason: `Priced at ${Math.round(ratio * 100)}% of the estimated value`,
      pricePaise: Number(listing.pricePaise),
      estimatePaise: Math.round(est.estimatePaise),
      ratio: Math.round(ratio * 100) / 100,
      method: est.method,
    },
  };
}

async function sellerSignals(listing: StoredListing): Promise<Raised[]> {
  if (listing.sellerType !== 'INDIVIDUAL' || !listing.sellerUserId) return []; // dealers are verified and bulk-list legitimately
  const out: Raised[] = [];
  const seller = await prisma.user.findUnique({ where: { id: listing.sellerUserId }, select: { createdAt: true } });
  const hours = seller ? (Date.now() - seller.createdAt.getTime()) / 3_600_000 : Infinity;
  if (hours < (await getSetting('fraud.newAccountHours'))) {
    out.push({ signal: 'NEW_ACCOUNT', score: SIGNAL_SCORES.NEW_ACCOUNT, details: { reason: 'Seller account is less than two days old', accountAgeHours: Math.round(hours) } });
  }
  const max = await getSetting('fraud.maxListingsPerDay');
  const recent = await prisma.listing.count({ where: { sellerUserId: listing.sellerUserId, createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
  if (recent > max) {
    out.push({ signal: 'LISTING_VELOCITY', score: SIGNAL_SCORES.LISTING_VELOCITY, details: { reason: `${recent} listings created in the last 24 hours`, count: recent, limit: max } });
  }
  return out;
}

/** Recomputes a listing's risk score from its open flags. */
export async function refreshListingScore(db: Prisma.TransactionClient | typeof prisma, listingId: string) {
  const agg = await db.riskFlag.aggregate({ where: { listingId, status: 'OPEN' }, _sum: { score: true } });
  const riskScore = Math.min(100, agg._sum.score ?? 0);
  await db.listing.update({ where: { id: listingId }, data: { riskScore } });
  return riskScore;
}

/**
 * Evaluates every listing signal and replaces the listing's open flags with the current result.
 * A signal that staff already cleared for this listing is not raised again.
 */
export async function assessListing(listing: StoredListing): Promise<{ score: number; signals: RiskSignal[] }> {
  // The hash columns are omitted by default, so read them explicitly.
  const hashes = await prisma.listing.findUniqueOrThrow({ where: { id: listing.id }, select: { registrationHash: true, vinHash: true } });
  const raised = (
    await Promise.all([
      duplicateSignal(listing, hashes.registrationHash, 'registrationHash', 'DUPLICATE_REGISTRATION'),
      duplicateSignal(listing, hashes.vinHash, 'vinHash', 'DUPLICATE_VIN'),
      priceSignal(listing),
      sellerSignals(listing),
    ])
  )
    .flat()
    .filter((r): r is Raised => !!r);

  const cleared = new Set(
    (await prisma.riskFlag.findMany({ where: { listingId: listing.id, status: 'CLEARED' }, select: { signal: true } })).map((f) => f.signal),
  );
  const keep = raised.filter((r) => !cleared.has(r.signal));

  const score = await prisma.$transaction(async (tx) => {
    await tx.riskFlag.deleteMany({ where: { listingId: listing.id, status: 'OPEN' } });
    if (keep.length) {
      await tx.riskFlag.createMany({
        data: keep.map((r) => ({ ...r, listingId: listing.id, userId: listing.sellerUserId })),
      });
    }
    return refreshListingScore(tx, listing.id);
  });
  if (keep.length) logger.info({ listingId: listing.id, score, signals: keep.map((k) => k.signal) }, 'listing risk flags raised');
  return { score, signals: keep.map((k) => k.signal) };
}

/** Flags a customer who sends an unusual burst of enquiries. Never blocks the enquiry itself. */
export async function assessEnquiryVelocity(customerId: string) {
  const max = await getSetting('fraud.maxEnquiriesPerHour');
  const count = await prisma.lead.count({ where: { customerId, createdAt: { gte: new Date(Date.now() - 3_600_000) } } });
  if (count <= max) return null;
  const open = await prisma.riskFlag.findFirst({ where: { userId: customerId, signal: 'ENQUIRY_VELOCITY', status: 'OPEN', listingId: null } });
  if (open) {
    return prisma.riskFlag.update({ where: { id: open.id }, data: { details: { reason: `${count} enquiries in the last hour`, count, limit: max } } });
  }
  return prisma.riskFlag.create({
    data: { signal: 'ENQUIRY_VELOCITY', score: SIGNAL_SCORES.ENQUIRY_VELOCITY, userId: customerId, details: { reason: `${count} enquiries in the last hour`, count, limit: max } },
  });
}

// ─────────────── Admin ───────────────

export const adminRisk = moduleRouter('/admin/risk', 'Admin: fraud monitoring');

const flagInclude = {
  listing: { select: { id: true, title: true, slug: true, status: true, riskScore: true } },
  user: { select: { id: true, name: true, email: true, phone: true, status: true } },
  reviewedBy: { select: { name: true } },
} satisfies Prisma.RiskFlagInclude;

adminRisk.get(
  '/flags',
  {
    summary: 'Risk flags (fraud review queue)',
    permission: 'listings.approve',
    query: pageQuery.extend({
      status: z.enum(['OPEN', 'CLEARED', 'CONFIRMED']).default('OPEN'),
      signal: z.enum(['DUPLICATE_REGISTRATION', 'DUPLICATE_VIN', 'PRICE_ANOMALY', 'NEW_ACCOUNT', 'LISTING_VELOCITY', 'ENQUIRY_VELOCITY']).optional(),
      listingId: z.uuid().optional(),
    }),
  },
  async ({ query }) => {
    const where: Prisma.RiskFlagWhereInput = {
      status: query.status,
      ...(query.signal ? { signal: query.signal } : {}),
      ...(query.listingId ? { listingId: query.listingId } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.riskFlag.findMany({ where, include: flagInclude, orderBy: [{ score: 'desc' }, { createdAt: 'asc' }], ...paginate(query) }),
      prisma.riskFlag.count({ where }),
    ]);
    return paged(items, total, query);
  },
);

adminRisk.get('/summary', { summary: 'Open risk flags by signal', permission: 'listings.approve' }, async () => {
  const rows = await prisma.riskFlag.groupBy({ by: ['signal'], where: { status: 'OPEN' }, _count: { _all: true } });
  const heldListings = await prisma.listing.count({ where: { status: 'PENDING_APPROVAL', riskScore: { gte: await getSetting('fraud.holdScore') } } });
  return { bySignal: rows.map((r) => ({ signal: r.signal, count: r._count._all })), open: rows.reduce((n, r) => n + r._count._all, 0), heldListings };
});

adminRisk.post(
  '/flags/:id/review',
  {
    summary: 'Clear (false alarm) or confirm (fraud) a risk flag',
    permission: 'listings.approve',
    params: idParams,
    body: z.object({ status: z.enum(['CLEARED', 'CONFIRMED']), note: z.string().min(3).max(500) }),
  },
  async ({ params, body, me, meta }) => {
    const flag = await prisma.riskFlag.findUnique({ where: { id: params.id } });
    if (!flag) throw notFound('Risk flag');
    if (flag.status !== 'OPEN') throw conflict('This flag has already been reviewed');
    const updated = await prisma.$transaction(async (tx) => {
      const f = await tx.riskFlag.update({
        where: { id: flag.id },
        data: { status: body.status, reviewNote: body.note, reviewedById: me.id, reviewedAt: new Date() },
        include: flagInclude,
      });
      if (f.listingId) await refreshListingScore(tx, f.listingId);
      return f;
    });
    await audit({ actorId: me.id, action: `risk.${body.status.toLowerCase()}`, entityType: 'RiskFlag', entityId: flag.id, before: { status: flag.status }, after: { status: body.status, note: body.note }, ip: meta.ip });
    return updated;
  },
);
