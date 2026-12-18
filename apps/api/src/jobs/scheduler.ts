import { prisma } from '../lib/prisma.js';
import { redis } from '../lib/redis.js';
import { logger } from '../lib/logger.js';
import { enqueue } from '../lib/queue.js';
import { expireOverdueAssignments } from '../modules/leadService.js';
import { processSubscriptionRenewals } from '../modules/billing.js';
import { notify } from '../modules/notifications.js';

/** Runs a task at most once per interval across all instances (Redis lock). */
async function once(name: string, ttlSec: number, fn: () => Promise<unknown>) {
  try {
    const ok = await redis().set(`lock:${name}`, String(process.pid), 'EX', ttlSec, 'NX');
    if (!ok) return;
  } catch {
    /* Redis down: still run; every task is idempotent */
  }
  try {
    await fn();
  } catch (err) {
    logger.error({ err, name }, 'scheduled task failed');
  }
}

export async function expireListings() {
  const now = new Date();
  const expired = await prisma.listing.findMany({ where: { status: 'ACTIVE', expiresAt: { lt: now } }, take: 500 });
  for (const l of expired) {
    await prisma.$transaction([
      prisma.listing.update({ where: { id: l.id }, data: { status: 'EXPIRED' } }),
      prisma.listingStatusHistory.create({ data: { listingId: l.id, fromStatus: 'ACTIVE', toStatus: 'EXPIRED', note: 'Listing period ended' } }),
    ]);
    await enqueue('search.index', { listingId: l.id });
    if (l.sellerUserId) await notify(l.sellerUserId, { template: 'listing.expired', title: 'Your listing has expired', body: `${l.title} is no longer visible. Renew it from your account.`, data: { url: '/account/listings' }, channels: ['EMAIL'] });
  }
  // Clear lapsed featured placements so relevance ordering stays correct.
  await prisma.listing.updateMany({ where: { featuredUntil: { lt: now } }, data: { featuredUntil: null } });
  return expired.length;
}

export async function housekeeping() {
  const day = new Date(Date.now() - 86400_000);
  await prisma.otpChallenge.deleteMany({ where: { createdAt: { lt: day } } });
  await prisma.session.deleteMany({ where: { OR: [{ expiresAt: { lt: new Date() } }, { revokedAt: { lt: new Date(Date.now() - 30 * 86400_000) } }] } });
  await prisma.listingView.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 180 * 86400_000) } } });
}

export function startScheduler() {
  const timers = [
    setInterval(() => once('leads.sla', 55, expireOverdueAssignments), 60_000),
    setInterval(() => once('listings.expiry', 590, expireListings), 600_000),
    setInterval(() => once('subscriptions.renewal', 3500, processSubscriptionRenewals), 3_600_000),
    setInterval(() => once('housekeeping', 3500, housekeeping), 3_600_000),
  ];
  logger.info('scheduler started');
  return () => timers.forEach(clearInterval);
}
