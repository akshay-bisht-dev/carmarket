import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { moduleRouter } from '../lib/route.js';
import { conflict } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import { clearAuthCache } from '../lib/auth.js';
import { readPrivateLocal } from '../lib/storage.js';
import { withPrivateFields } from './listingService.js';

export const privacy = moduleRouter('/privacy', 'Privacy & consent');
export const files = moduleRouter('/files', 'Files');

const PURPOSES = ['MARKETING_EMAIL', 'MARKETING_SMS', 'MARKETING_WHATSAPP', 'PARTNER_SHARING'] as const;

privacy.get('/consents', { summary: 'My current consent choices', auth: 'required' }, async ({ me }) => {
  const rows = await prisma.consent.findMany({ where: { userId: me.id }, orderBy: { createdAt: 'desc' } });
  const latest = new Map<string, (typeof rows)[0]>();
  rows.forEach((r) => !latest.has(r.purpose) && latest.set(r.purpose, r));
  return [...latest.values()].map((r) => ({ purpose: r.purpose, granted: r.granted, version: r.version, at: r.createdAt }));
});

privacy.post(
  '/consents',
  { summary: 'Grant or withdraw consent (append-only history)', auth: 'required', body: z.object({ purpose: z.enum(PURPOSES), granted: z.boolean() }) },
  async ({ me, body, meta }) => {
    await prisma.consent.create({ data: { userId: me.id, purpose: body.purpose, granted: body.granted, version: '2026-01', ip: meta.ip } });
    return { purpose: body.purpose, granted: body.granted };
  },
);

/** Machine-readable copy of everything we hold about the user (data portability). */
export async function exportUserData(userId: string) {
  const [user, consents, listings, leads, favourites, savedSearches, reviews, dealerReviews, tickets, notifications, sessions, enquiries] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, name: true, email: true, phone: true, locale: true, createdAt: true, lastLoginAt: true, phoneVerifiedAt: true, emailVerifiedAt: true } }),
    prisma.consent.findMany({ where: { userId } }),
    prisma.listing.findMany({ where: { sellerUserId: userId } }),
    prisma.lead.findMany({ where: { customerId: userId } }),
    prisma.favourite.findMany({ where: { userId } }),
    prisma.savedSearch.findMany({ where: { userId } }),
    prisma.modelReview.findMany({ where: { userId } }),
    prisma.dealerReview.findMany({ where: { userId } }),
    prisma.supportTicket.findMany({ where: { customerId: userId }, include: { messages: true } }),
    prisma.notification.findMany({ where: { userId }, take: 500, orderBy: { createdAt: 'desc' } }),
    prisma.session.findMany({ where: { userId }, select: { createdAt: true, ip: true, userAgent: true, revokedAt: true } }),
    prisma.partnerEnquiry.findMany({ where: { userId } }),
  ]);
  return { exportedAt: new Date(), user, consents, listings: listings.map(withPrivateFields), leads, favourites, savedSearches, reviews, dealerReviews, tickets, notifications, sessions, partnerEnquiries: enquiries };
}

privacy.get('/export', { summary: 'Download my data (JSON)', auth: 'required', rateLimit: { max: 5, windowSec: 3600, key: 'user' } }, async ({ me, res, meta }) => {
  await audit({ actorId: me.id, action: 'privacy.export', entityType: 'User', entityId: me.id, ip: meta.ip });
  res.setHeader('content-disposition', 'attachment; filename="carmarket-my-data.json"');
  return exportUserData(me.id);
});

privacy.get('/requests', { summary: 'My privacy requests', auth: 'required' }, ({ me }) => prisma.privacyRequest.findMany({ where: { userId: me.id }, orderBy: { createdAt: 'desc' } }));

privacy.post(
  '/requests',
  { summary: 'Request account deletion or data correction', auth: 'required', status: 201, body: z.object({ type: z.enum(['DELETE', 'CORRECT', 'EXPORT']), details: z.string().max(2000).optional() }) },
  async ({ me, body }) => {
    const open = await prisma.privacyRequest.findFirst({ where: { userId: me.id, type: body.type, status: { in: ['RECEIVED', 'IN_PROGRESS'] } } });
    if (open) throw conflict('You already have an open request of this type');
    return prisma.privacyRequest.create({ data: { userId: me.id, type: body.type, details: body.details } });
  },
);

/**
 * Erasure: personal data is anonymised; financial and audit records that the law requires us
 * to retain are kept but no longer linked to identifiable contact details.
 */
export async function anonymiseUser(userId: string, actorId: string) {
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { name: 'Deleted user', email: null, phone: null, passwordHash: null, googleSub: null, mfaSecret: null, mfaEnabled: false, status: 'DELETED', deletedAt: new Date(), referralCode: null },
    });
    await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.listing.updateMany({ where: { sellerUserId: userId, status: { in: ['ACTIVE', 'PENDING_APPROVAL', 'DRAFT'] } }, data: { status: 'INACTIVE' } });
    await tx.lead.updateMany({ where: { customerId: userId }, data: { name: 'Deleted user', phone: '', email: null, message: null } });
    await tx.favourite.deleteMany({ where: { userId } });
    await tx.savedSearch.deleteMany({ where: { userId } });
    await tx.pushSubscription.deleteMany({ where: { userId } });
    await tx.listingView.deleteMany({ where: { userId } });
  });
  clearAuthCache(userId);
  await audit({ actorId, action: 'privacy.anonymise', entityType: 'User', entityId: userId });
}

files.get('/private', { summary: 'Serve a private file via a signed, expiring link (local storage driver)', query: z.object({ key: z.string(), exp: z.coerce.number(), sig: z.string() }) }, async ({ query, res }) => {
  const buf = await readPrivateLocal(query.key, query.exp, query.sig);
  res.setHeader('cache-control', 'private, no-store');
  res.setHeader('content-disposition', 'inline');
  res.setHeader('x-content-type-options', 'nosniff');
  res.type(query.key.endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream').send(buf);
});
