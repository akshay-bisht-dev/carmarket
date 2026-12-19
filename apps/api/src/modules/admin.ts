import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { moduleRouter, idParams, pageQuery, paginate, paged, zRupees } from '../lib/route.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import { clearAuthCache } from '../lib/auth.js';
import { allSettings, clearSettingsCache, getSetting, SETTING_DEFAULTS, type SettingKey } from '../lib/settings.js';
import { enqueue } from '../lib/queue.js';
import { rupeesToPaise, slugify } from '../lib/util.js';
import { documentLink, publish, recordStatus, reject, withPrivateFields } from './listingService.js';
import { assignLead, eligibleDealers, resolveDispute } from './leadService.js';
import { refundPayment, renderInvoice } from './billing.js';
import { creditWallet, debitWallet, walletSummary } from './wallet.js';
import { refreshDealerRating } from './services.js';
import { anonymiseUser, exportUserData } from './privacy.js';
import { notify } from './notifications.js';
import { qualifyReferral } from './growth.js';

const a = moduleRouter('/admin', 'Admin');
export default a;
export const ads = moduleRouter('/ads', 'Advertising');

// ─────────────── Overview ───────────────

a.get('/overview', { summary: 'Admin dashboard KPIs and work queues', permission: 'dashboard.read' }, async () => {
  const since = new Date(Date.now() - 30 * 86400_000);
  const [users, dealers, pendingDealers, activeListings, pendingListings, leads30, unassigned, openDisputes, openReports, openTickets, revenue30, pendingReviews, privacy] = await Promise.all([
    prisma.user.count({ where: { status: 'ACTIVE' } }),
    prisma.dealer.count({ where: { status: 'VERIFIED' } }),
    prisma.dealer.count({ where: { status: 'PENDING' } }),
    prisma.listing.count({ where: { status: 'ACTIVE' } }),
    prisma.listing.count({ where: { status: 'PENDING_APPROVAL' } }),
    prisma.lead.count({ where: { createdAt: { gte: since } } }),
    prisma.lead.count({ where: { status: 'UNASSIGNED' } }),
    prisma.leadDispute.count({ where: { status: 'OPEN' } }),
    prisma.report.count({ where: { status: 'OPEN' } }),
    prisma.supportTicket.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
    prisma.payment.aggregate({ where: { status: { in: ['CAPTURED', 'PARTIALLY_REFUNDED'] }, capturedAt: { gte: since } }, _sum: { amountPaise: true, refundedPaise: true } }),
    prisma.modelReview.count({ where: { status: 'PENDING' } }),
    prisma.privacyRequest.count({ where: { status: { in: ['RECEIVED', 'IN_PROGRESS'] } } }),
  ]);
  return {
    totals: { users, dealers, activeListings, leads30, revenue30Paise: (revenue30._sum.amountPaise ?? 0n) },
    queues: { pendingDealers, pendingListings, unassignedLeads: unassigned, openDisputes, openReports, openTickets, pendingReviews, privacyRequests: privacy },
  };
});

// ─────────────── Users & roles ───────────────

a.get('/users', { summary: 'Search users', permission: 'users.read', query: pageQuery.extend({ q: z.string().max(100).optional(), role: z.string().optional(), status: z.enum(['ACTIVE', 'SUSPENDED', 'DELETED']).optional() }) }, async ({ query }) => {
  const where: Prisma.UserWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.role ? { roles: { some: { role: { key: query.role } } } } : {}),
    ...(query.q ? { OR: [{ name: { contains: query.q, mode: 'insensitive' } }, { email: { contains: query.q.toLowerCase() } }, { phone: { contains: query.q } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.user.findMany({ where, orderBy: { createdAt: 'desc' }, ...paginate(query), select: { id: true, name: true, email: true, phone: true, status: true, createdAt: true, lastLoginAt: true, phoneVerifiedAt: true, mfaEnabled: true, roles: { select: { role: { select: { key: true } } } } } }),
    prisma.user.count({ where }),
  ]);
  return paged(rows.map((u) => ({ ...u, roles: u.roles.map((r) => r.role.key) })), total, query);
});

a.get('/users/:id', { summary: 'User detail', permission: 'users.read', params: idParams }, async ({ params }) => {
  const u = await prisma.user.findUnique({
    where: { id: params.id },
    select: {
      id: true, name: true, email: true, phone: true, status: true, locale: true, createdAt: true, lastLoginAt: true, phoneVerifiedAt: true, emailVerifiedAt: true, mfaEnabled: true,
      roles: { select: { role: { select: { key: true, name: true } } } },
      dealerMemberships: { include: { dealer: { select: { id: true, displayName: true, status: true } } } },
      _count: { select: { listings: true, leads: true, tickets: true, reports: true } },
    },
  });
  if (!u) throw notFound('User');
  return u;
});

a.patch('/users/:id/status', { summary: 'Suspend or reactivate a user', permission: 'users.write', params: idParams, body: z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']), reason: z.string().min(3).max(500) }) }, async ({ params, body, me, meta }) => {
  if (params.id === me.id) throw forbidden('You cannot change your own status');
  const before = await prisma.user.findUnique({ where: { id: params.id } });
  if (!before) throw notFound('User');
  await prisma.user.update({ where: { id: params.id }, data: { status: body.status } });
  if (body.status === 'SUSPENDED') await prisma.session.updateMany({ where: { userId: params.id, revokedAt: null }, data: { revokedAt: new Date() } });
  clearAuthCache(params.id);
  await audit({ actorId: me.id, action: `user.${body.status.toLowerCase()}`, entityType: 'User', entityId: params.id, before: { status: before.status }, after: body, ip: meta.ip });
});

a.put('/users/:id/roles', { summary: 'Set a user’s platform roles', permission: 'roles.manage', params: idParams, body: z.object({ roles: z.array(z.string()).max(20) }) }, async ({ params, body, me, meta }) => {
  const roles = await prisma.role.findMany({ where: { key: { in: body.roles } } });
  if (roles.length !== body.roles.length) throw badRequest('Unknown role');
  if (roles.some((r) => r.key === 'SUPER_ADMIN') && !me.roles.includes('SUPER_ADMIN')) throw forbidden('Only a super admin can grant super admin');
  const before = await prisma.userRole.findMany({ where: { userId: params.id }, include: { role: true } });
  if (params.id === me.id && before.some((r) => r.role.key === 'SUPER_ADMIN') && !body.roles.includes('SUPER_ADMIN')) throw forbidden('You cannot remove your own super admin role');
  await prisma.$transaction([
    prisma.userRole.deleteMany({ where: { userId: params.id } }),
    prisma.userRole.createMany({ data: roles.map((r) => ({ userId: params.id, roleId: r.id, grantedBy: me.id })) }),
  ]);
  clearAuthCache(params.id);
  await audit({ actorId: me.id, action: 'user.roles_set', entityType: 'User', entityId: params.id, before: before.map((r) => r.role.key), after: body.roles, ip: meta.ip });
});

a.post('/users/:id/revoke-sessions', { summary: 'Sign a user out everywhere', permission: 'users.write', params: idParams }, async ({ params, me }) => {
  await prisma.session.updateMany({ where: { userId: params.id, revokedAt: null }, data: { revokedAt: new Date() } });
  clearAuthCache(params.id);
  await audit({ actorId: me.id, action: 'user.sessions_revoked', entityType: 'User', entityId: params.id });
});

a.get('/roles', { summary: 'Roles with permissions', permission: 'roles.manage' }, async () => {
  const roles = await prisma.role.findMany({ include: { permissions: { include: { permission: true } }, _count: { select: { users: true } } }, orderBy: { name: 'asc' } });
  return roles.map((r) => ({ ...r, permissions: r.permissions.map((p) => p.permission.key), userCount: r._count.users }));
});

a.get('/permissions', { summary: 'All permission keys', permission: 'roles.manage' }, () => prisma.permission.findMany({ orderBy: { key: 'asc' } }));

const roleBody = z.object({ name: z.string().min(2).max(60), description: z.string().max(300).optional(), privileged: z.boolean().default(true), permissions: z.array(z.string()).default([]) });

async function setRolePermissions(roleId: string, keys: string[]) {
  const perms = await prisma.permission.findMany({ where: { key: { in: keys } } });
  if (perms.length !== keys.length) throw badRequest('Unknown permission');
  await prisma.$transaction([prisma.rolePermission.deleteMany({ where: { roleId } }), prisma.rolePermission.createMany({ data: perms.map((p) => ({ roleId, permissionId: p.id })) })]);
}

a.post('/roles', { summary: 'Create a custom role', permission: 'roles.manage', body: roleBody.extend({ key: z.string().regex(/^[A-Z_]{3,40}$/) }), status: 201 }, async ({ body, me }) => {
  const role = await prisma.role.create({ data: { key: body.key, name: body.name, description: body.description, privileged: body.privileged } }).catch(() => {
    throw conflict('A role with this key already exists');
  });
  await setRolePermissions(role.id, body.permissions);
  await audit({ actorId: me.id, action: 'role.create', entityType: 'Role', entityId: role.id, after: body });
  return role;
});

a.patch('/roles/:id', { summary: 'Update a role and its permissions', permission: 'roles.manage', params: idParams, body: roleBody.partial() }, async ({ params, body, me }) => {
  const role = await prisma.role.findUnique({ where: { id: params.id }, include: { permissions: { include: { permission: true } } } });
  if (!role) throw notFound('Role');
  if (role.key === 'SUPER_ADMIN') throw forbidden('The super admin role cannot be modified');
  const { permissions, ...rest } = body;
  await prisma.role.update({ where: { id: role.id }, data: rest });
  if (permissions) await setRolePermissions(role.id, permissions);
  clearAuthCache();
  await audit({ actorId: me.id, action: 'role.update', entityType: 'Role', entityId: role.id, before: role.permissions.map((p) => p.permission.key), after: body });
  return prisma.role.findUnique({ where: { id: role.id } });
});

// ─────────────── Dealers ───────────────

a.get('/dealers', { summary: 'Dealers (verification queue)', permission: 'dealers.read', query: pageQuery.extend({ status: z.enum(['PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED']).optional(), q: z.string().max(100).optional() }) }, async ({ query }) => {
  const where: Prisma.DealerWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.q ? { OR: [{ displayName: { contains: query.q, mode: 'insensitive' } }, { legalName: { contains: query.q, mode: 'insensitive' } }, { gstin: { contains: query.q.toUpperCase() } }] } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.dealer.findMany({ where, orderBy: { createdAt: 'desc' }, ...paginate(query), include: { _count: { select: { documents: true, listings: true, branches: true } }, performance: true } }),
    prisma.dealer.count({ where }),
  ]);
  return paged(items, total, query);
});

a.get('/dealers/:id', { summary: 'Dealer detail for verification', permission: 'dealers.read', params: idParams }, async ({ params }) => {
  const d = await prisma.dealer.findUnique({
    where: { id: params.id },
    include: {
      branches: { include: { city: true } },
      members: { include: { user: { select: { id: true, name: true, email: true, phone: true } } } },
      documents: true,
      subscriptions: { include: { plan: true }, orderBy: { createdAt: 'desc' }, take: 5 },
      performance: true,
    },
  });
  if (!d) throw notFound('Dealer');
  return { ...d, wallet: await walletSummary(d.id) };
});

async function setDealerStatus(id: string, to: 'VERIFIED' | 'REJECTED' | 'SUSPENDED', actorId: string, reason?: string) {
  const before = await prisma.dealer.findUnique({ where: { id } });
  if (!before) throw notFound('Dealer');
  const allowed: Record<string, string[]> = { VERIFIED: ['PENDING', 'REJECTED', 'SUSPENDED'], REJECTED: ['PENDING'], SUSPENDED: ['VERIFIED'] };
  if (!allowed[to]!.includes(before.status)) throw conflict(`Cannot change a ${before.status} dealer to ${to}`);
  const d = await prisma.dealer.update({
    where: { id },
    data: { status: to, rejectionReason: to === 'VERIFIED' ? null : reason, ...(to === 'VERIFIED' ? { verifiedAt: new Date(), verifiedById: actorId } : {}) },
  });
  if (to === 'SUSPENDED') {
    const listings = await prisma.listing.findMany({ where: { dealerId: id, status: 'ACTIVE' }, select: { id: true } });
    listings.forEach((l) => enqueue('search.index', { listingId: l.id }));
  }
  await audit({ actorId, action: `dealer.${to.toLowerCase()}`, entityType: 'Dealer', entityId: id, before: { status: before.status }, after: { status: to, reason } });
  const owners = await prisma.dealerMember.findMany({ where: { dealerId: id, role: 'OWNER' } });
  for (const o of owners) {
    await notify(o.userId, {
      template: `dealer.${to.toLowerCase()}`,
      title: to === 'VERIFIED' ? 'Your dealership is verified' : to === 'REJECTED' ? 'Dealership verification unsuccessful' : 'Your dealership has been suspended',
      body: to === 'VERIFIED' ? 'You can now publish listings and receive leads.' : (reason ?? ''),
      data: { url: '/dealer' },
      channels: ['EMAIL', 'SMS'],
    });
    if (to === 'VERIFIED') await qualifyReferral(o.userId);
  }
  return d;
}

a.post('/dealers/:id/verify', { summary: 'Verify a dealer', permission: 'dealers.verify', params: idParams }, ({ params, me }) => setDealerStatus(params.id, 'VERIFIED', me.id));
a.post('/dealers/:id/reject', { summary: 'Reject a dealer application', permission: 'dealers.verify', params: idParams, body: z.object({ reason: z.string().min(5).max(500) }) }, ({ params, me, body }) => setDealerStatus(params.id, 'REJECTED', me.id, body.reason));
a.post('/dealers/:id/suspend', { summary: 'Suspend a dealer', permission: 'dealers.verify', params: idParams, body: z.object({ reason: z.string().min(5).max(500) }) }, ({ params, me, body }) => setDealerStatus(params.id, 'SUSPENDED', me.id, body.reason));
a.post('/dealers/:id/reinstate', { summary: 'Reinstate a suspended dealer', permission: 'dealers.verify', params: idParams }, ({ params, me }) => setDealerStatus(params.id, 'VERIFIED', me.id));

a.post(
  '/dealers/:id/wallet-adjust',
  { summary: 'Manual wallet/credit adjustment (ledgered)', permission: 'payments.refund', params: idParams, body: z.object({ currency: z.enum(['INR', 'CREDIT']), amount: z.number().int().refine((n) => n !== 0), reason: z.string().min(5).max(300) }) },
  async ({ params, body, me }) => {
    const amount = body.currency === 'INR' ? rupeesToPaise(Math.abs(body.amount)) : BigInt(Math.abs(body.amount));
    const entry = await prisma.$transaction((tx) => (body.amount > 0 ? creditWallet : debitWallet)(tx, params.id, { currency: body.currency, amount, type: 'ADJUSTMENT', description: body.reason, actorId: me.id }));
    await audit({ actorId: me.id, action: 'wallet.adjust', entityType: 'Dealer', entityId: params.id, after: body });
    return entry;
  },
);

// ─────────────── Documents ───────────────

a.get('/documents/:id/url', { summary: 'Short-lived signed link to a private document', permission: 'documents.review', params: idParams }, async ({ params, me }) => {
  const d = await documentLink(params.id);
  await audit({ actorId: me.id, action: 'document.view', entityType: 'Document', entityId: d.id });
  return { url: d.url, expiresInSec: d.expiresInSec, mimeType: d.mimeType, type: d.type };
});

a.post('/documents/:id/review', { summary: 'Approve or reject a document', permission: 'documents.review', params: idParams, body: z.object({ status: z.enum(['APPROVED', 'REJECTED']), note: z.string().max(500).optional() }) }, async ({ params, body, me }) => {
  const d = await prisma.document.update({ where: { id: params.id }, data: { status: body.status, reviewNote: body.note, reviewedById: me.id } });
  await audit({ actorId: me.id, action: `document.${body.status.toLowerCase()}`, entityType: 'Document', entityId: d.id, after: body });
  return d;
});

// ─────────────── Listings ───────────────

a.get(
  '/listings',
  { summary: 'Listings (approval queue)', permission: 'listings.read', query: pageQuery.extend({ status: z.enum(['DRAFT', 'PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'SOLD', 'INACTIVE', 'EXPIRED']).optional(), type: z.enum(['NEW', 'USED']).optional(), sellerType: z.enum(['DEALER', 'INDIVIDUAL']).optional(), q: z.string().max(100).optional(), sort: z.enum(['oldest', 'newest', 'risk']).optional() }) },
  async ({ query }) => {
    const where: Prisma.ListingWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.sellerType ? { sellerType: query.sellerType } : {}),
      ...(query.q ? { title: { contains: query.q, mode: 'insensitive' } } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.listing.findMany({
        where,
        orderBy:
          query.sort === 'risk'
            ? [{ riskScore: 'desc' }, { updatedAt: 'asc' }]
            : { updatedAt: (query.sort ?? (query.status === 'PENDING_APPROVAL' ? 'oldest' : 'newest')) === 'oldest' ? 'asc' : 'desc' },
        ...paginate(query),
        include: { photos: { take: 1 }, dealer: { select: { displayName: true, status: true } }, seller: { select: { name: true, phone: true, phoneVerifiedAt: true } }, city: { select: { name: true } }, _count: { select: { documents: true, photos: true } } },
      }),
      prisma.listing.count({ where }),
    ]);
    return paged(items.map(withPrivateFields), total, query);
  },
);

a.get('/listings/:id', { summary: 'Listing review detail', permission: 'listings.read', params: idParams }, async ({ params }) => {
  const l = await prisma.listing.findUnique({
    where: { id: params.id },
    include: {
      photos: { orderBy: { sortOrder: 'asc' } },
      documents: true,
      statusHistory: { orderBy: { createdAt: 'desc' } },
      priceHistory: { orderBy: { createdAt: 'desc' } },
      variant: { include: { generation: { include: { model: { include: { brand: true } } } } } },
      dealer: true,
      seller: { select: { id: true, name: true, phone: true, email: true, phoneVerifiedAt: true, createdAt: true } },
      city: true,
    },
  });
  if (!l) throw notFound('Listing');
  // Possible duplicates: same registration number or VIN on another live listing (indexed blind-index lookup).
  const h = await prisma.listing.findUniqueOrThrow({ where: { id: l.id }, select: { registrationHash: true, vinHash: true } });
  const match = [h.registrationHash && { registrationHash: h.registrationHash }, h.vinHash && { vinHash: h.vinHash }].filter(Boolean) as Prisma.ListingWhereInput[];
  const dupes = match.length
    ? await prisma.listing.findMany({ where: { id: { not: l.id }, status: { in: ['ACTIVE', 'PENDING_APPROVAL'] }, OR: match }, select: { id: true, title: true, status: true }, take: 20 })
    : [];
  const riskFlags = await prisma.riskFlag.findMany({ where: { listingId: l.id }, include: { reviewedBy: { select: { name: true } } }, orderBy: [{ status: 'asc' }, { score: 'desc' }] });
  return { ...withPrivateFields(l), possibleDuplicates: dupes, riskFlags, riskHoldScore: await getSetting('fraud.holdScore') };
});

a.post('/listings/:id/approve', { summary: 'Approve and publish a listing', permission: 'listings.approve', params: idParams }, async ({ params, me }) => {
  const l = await prisma.listing.findUnique({ where: { id: params.id } });
  if (!l) throw notFound('Listing');
  if (l.status !== 'PENDING_APPROVAL') throw conflict('Only listings awaiting approval can be approved');
  if (l.dealerId && (await prisma.dealer.findUnique({ where: { id: l.dealerId } }))?.status !== 'VERIFIED') throw conflict('The dealer is not verified');
  return publish(l, me.id);
});

a.post('/listings/:id/reject', { summary: 'Reject a listing with a reason', permission: 'listings.approve', params: idParams, body: z.object({ reason: z.string().min(5).max(500) }) }, async ({ params, me, body }) => {
  const l = await prisma.listing.findUnique({ where: { id: params.id } });
  if (!l) throw notFound('Listing');
  return reject(l, me.id, body.reason);
});

a.post('/listings/:id/deactivate', { summary: 'Take a live listing down (moderation)', permission: 'listings.approve', params: idParams, body: z.object({ reason: z.string().min(5).max(500) }) }, async ({ params, me, body }) => {
  const l = await prisma.listing.findUnique({ where: { id: params.id } });
  if (!l) throw notFound('Listing');
  const u = await prisma.$transaction(async (tx) => {
    await recordStatus(tx, l, 'INACTIVE', me.id, `Moderation: ${body.reason}`);
    return tx.listing.update({ where: { id: l.id }, data: { status: 'INACTIVE', rejectionReason: body.reason } });
  });
  await audit({ actorId: me.id, action: 'listing.deactivate', entityType: 'Listing', entityId: l.id, after: body });
  await enqueue('search.index', { listingId: l.id });
  return u;
});

// ─────────────── Leads & disputes ───────────────

a.get('/leads', { summary: 'All leads', permission: 'leads.read', query: pageQuery.extend({ status: z.string().optional(), dealerId: z.uuid().optional(), type: z.string().optional() }) }, async ({ query }) => {
  const where: Prisma.LeadWhereInput = {
    ...(query.status ? { status: query.status as never } : {}),
    ...(query.dealerId ? { currentDealerId: query.dealerId } : {}),
    ...(query.type ? { type: query.type as never } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.lead.findMany({ where, orderBy: { createdAt: 'desc' }, ...paginate(query), include: { currentDealer: { select: { displayName: true } }, model: { select: { name: true } }, listing: { select: { title: true } }, city: { select: { name: true } } } }),
    prisma.lead.count({ where }),
  ]);
  return paged(items, total, query);
});

a.get('/leads/:id', { summary: 'Lead with assignment history', permission: 'leads.read', params: idParams }, async ({ params }) => {
  const l = await prisma.lead.findUnique({
    where: { id: params.id },
    include: { assignments: { include: { dealer: { select: { displayName: true } } }, orderBy: { assignedAt: 'desc' } }, activities: { orderBy: { createdAt: 'desc' } }, disputes: true, listing: { select: { title: true, slug: true } }, model: { include: { brand: true } }, city: true },
  });
  if (!l) throw notFound('Lead');
  return l;
});

a.get('/leads/:id/eligible-dealers', { summary: 'Dealers eligible for automatic assignment', permission: 'leads.assign', params: idParams }, async ({ params }) => {
  const lead = await prisma.lead.findUnique({ where: { id: params.id }, include: { assignments: true, city: true, model: { include: { brand: true } } } });
  if (!lead) throw notFound('Lead');
  const list = await prisma.$transaction((tx) => eligibleDealers(tx, lead));
  return list.map((d) => ({ id: d.id, displayName: d.displayName, score: d.performance?.score ?? 50, activeLeads: d._count.leadAssignments }));
});

a.post('/leads/:id/assign', { summary: 'Admin override: assign to a specific dealer', permission: 'leads.assign', params: idParams, body: z.object({ dealerId: z.uuid(), reason: z.string().min(3).max(300) }) }, ({ params, body, me }) =>
  assignLead(params.id, { dealerId: body.dealerId, byAdminId: me.id, reason: body.reason, chargeCredits: false }),
);

a.post('/leads/:id/auto-assign', { summary: 'Run automatic assignment now', permission: 'leads.assign', params: idParams }, async ({ params }) => {
  await prisma.lead.update({ where: { id: params.id }, data: { assignmentAttempts: 0 } });
  return assignLead(params.id, {});
});

a.get('/disputes', { summary: 'Lead disputes', permission: 'disputes.resolve', query: z.object({ status: z.enum(['OPEN', 'APPROVED', 'REJECTED']).default('OPEN') }) }, ({ query }) =>
  prisma.leadDispute.findMany({ where: { status: query.status }, include: { dealer: { select: { displayName: true } }, lead: { select: { name: true, phone: true, type: true, createdAt: true } } }, orderBy: { createdAt: 'asc' } }),
);

a.post('/disputes/:id/resolve', { summary: 'Approve (refund credits) or reject a dispute', permission: 'disputes.resolve', params: idParams, body: z.object({ approve: z.boolean(), resolution: z.string().min(3).max(500) }) }, ({ params, body, me }) =>
  resolveDispute(params.id, me.id, body.approve, body.resolution),
);

a.get('/dealer-performance', { summary: 'Dealer lead-handling performance', permission: 'leads.read' }, () =>
  prisma.dealerPerformance.findMany({ include: { dealer: { select: { displayName: true, status: true } } }, orderBy: { score: 'desc' } }),
);

// ─────────────── Payments, plans, credit packs ───────────────

a.get('/payments', { summary: 'Payments', permission: 'payments.read', query: pageQuery.extend({ status: z.string().optional(), dealerId: z.uuid().optional() }) }, async ({ query }) => {
  const where: Prisma.PaymentWhereInput = { ...(query.status ? { status: query.status as never } : {}), ...(query.dealerId ? { dealerId: query.dealerId } : {}) };
  const [items, total] = await Promise.all([
    prisma.payment.findMany({ where, orderBy: { createdAt: 'desc' }, ...paginate(query), include: { dealer: { select: { displayName: true } }, invoice: { select: { id: true, number: true } }, refunds: true } }),
    prisma.payment.count({ where }),
  ]);
  return paged(items, total, query);
});

a.post(
  '/payments/:id/refund',
  { summary: 'Refund a payment (full or partial)', permission: 'payments.refund', params: idParams, body: z.object({ amount: zRupees, reason: z.string().min(5).max(300), reverseCredits: z.number().int().min(0).optional(), reverseWallet: z.number().min(0).optional() }) },
  ({ params, body, me }) => refundPayment(params.id, me.id, rupeesToPaise(body.amount), body.reason, { credits: body.reverseCredits, walletPaise: body.reverseWallet ? rupeesToPaise(body.reverseWallet) : undefined }),
);

a.get('/invoices/:id/html', { summary: 'Printable invoice', permission: 'payments.read', params: idParams }, async ({ params, res }) => {
  const inv = await prisma.invoice.findUnique({ where: { id: params.id } });
  if (!inv) throw notFound('Invoice');
  res.type('html').send(renderInvoice(inv));
});

const planBody = z.object({ code: z.string().regex(/^[A-Z0-9_]{2,30}$/), name: z.string().min(2), tier: z.number().int().min(0), interval: z.enum(['MONTHLY', 'QUARTERLY', 'YEARLY']), price: z.number().min(0), leadCreditsPerCycle: z.number().int().min(0), maxListings: z.number().int().min(1), maxStaff: z.number().int().min(1), featuredSlots: z.number().int().min(0).default(0), features: z.array(z.string()).default([]), isActive: z.boolean().default(true) });
const planData = ({ price, ...p }: Partial<z.infer<typeof planBody>>) => ({ ...p, ...(price !== undefined ? { pricePaise: rupeesToPaise(price) } : {}) });

a.get('/plans', { summary: 'All plans', permission: 'plans.manage' }, () => prisma.plan.findMany({ orderBy: [{ tier: 'asc' }, { interval: 'asc' }], include: { _count: { select: { subscriptions: { where: { status: 'ACTIVE' } } } } } }));
a.post('/plans', { summary: 'Create plan', permission: 'plans.manage', body: planBody, status: 201 }, async ({ body, me }) => {
  const p = await prisma.plan.create({ data: planData(body) as never });
  await audit({ actorId: me.id, action: 'plan.create', entityType: 'Plan', entityId: p.id, after: p });
  return p;
});
a.patch('/plans/:id', { summary: 'Update plan (existing subscriptions keep their terms until renewal)', permission: 'plans.manage', params: idParams, body: planBody.partial() }, async ({ params, body, me }) => {
  const before = await prisma.plan.findUnique({ where: { id: params.id } });
  const p = await prisma.plan.update({ where: { id: params.id }, data: planData(body) });
  await audit({ actorId: me.id, action: 'plan.update', entityType: 'Plan', entityId: p.id, before, after: p });
  return p;
});
a.get('/credit-packs', { summary: 'Credit packs', permission: 'plans.manage' }, () => prisma.creditPack.findMany({ orderBy: { credits: 'asc' } }));
a.post('/credit-packs', { summary: 'Create credit pack', permission: 'plans.manage', body: z.object({ name: z.string().min(2), credits: z.number().int().positive(), price: z.number().positive(), isActive: z.boolean().default(true) }), status: 201 }, ({ body }) =>
  prisma.creditPack.create({ data: { name: body.name, credits: body.credits, pricePaise: rupeesToPaise(body.price), isActive: body.isActive } }),
);
a.patch('/credit-packs/:id', { summary: 'Update credit pack', permission: 'plans.manage', params: idParams, body: z.object({ name: z.string().optional(), isActive: z.boolean().optional(), price: z.number().positive().optional() }) }, ({ params, body }) =>
  prisma.creditPack.update({ where: { id: params.id }, data: { name: body.name, isActive: body.isActive, ...(body.price ? { pricePaise: rupeesToPaise(body.price) } : {}) } }),
);

// ─────────────── Moderation ───────────────

a.get('/reviews', { summary: 'Review moderation queue', permission: 'reviews.moderate', query: z.object({ status: z.enum(['PENDING', 'PUBLISHED', 'REJECTED']).default('PENDING') }) }, async ({ query }) => ({
  models: await prisma.modelReview.findMany({ where: { status: query.status }, include: { user: { select: { name: true } }, model: { select: { name: true, brand: { select: { name: true } } } } }, orderBy: { createdAt: 'asc' }, take: 100 }),
  dealers: await prisma.dealerReview.findMany({ where: { status: query.status }, include: { user: { select: { name: true } }, dealer: { select: { displayName: true } } }, orderBy: { createdAt: 'asc' }, take: 100 }),
}));

a.post('/reviews/:id/moderate', { summary: 'Publish or reject a review', permission: 'reviews.moderate', params: idParams, body: z.object({ kind: z.enum(['MODEL', 'DEALER']), status: z.enum(['PUBLISHED', 'REJECTED']) }) }, async ({ params, body, me }) => {
  if (body.kind === 'MODEL') await prisma.modelReview.update({ where: { id: params.id }, data: { status: body.status } });
  else {
    const r = await prisma.dealerReview.update({ where: { id: params.id }, data: { status: body.status } });
    await refreshDealerRating(r.dealerId);
  }
  await audit({ actorId: me.id, action: `review.${body.status.toLowerCase()}`, entityType: `${body.kind === 'MODEL' ? 'Model' : 'Dealer'}Review`, entityId: params.id });
});

a.get('/reports', { summary: 'User reports', permission: 'reports.moderate', query: z.object({ status: z.enum(['OPEN', 'ACTIONED', 'DISMISSED']).default('OPEN') }) }, ({ query }) =>
  prisma.report.findMany({ where: { status: query.status }, include: { reporter: { select: { name: true } } }, orderBy: { createdAt: 'asc' }, take: 200 }),
);

a.post('/reports/:id/resolve', { summary: 'Resolve a report', permission: 'reports.moderate', params: idParams, body: z.object({ action: z.enum(['ACTIONED', 'DISMISSED']), resolution: z.string().min(3).max(500) }) }, async ({ params, body, me }) => {
  const r = await prisma.report.update({ where: { id: params.id }, data: { status: body.action, resolution: body.resolution, handledById: me.id, resolvedAt: new Date() } });
  await audit({ actorId: me.id, action: `report.${body.action.toLowerCase()}`, entityType: 'Report', entityId: r.id, after: body });
  return r;
});

// ─────────────── Support ───────────────

a.get('/tickets', { summary: 'Support tickets', permission: 'tickets.manage', query: pageQuery.extend({ status: z.string().optional() }) }, async ({ query }) => {
  const where = query.status ? { status: query.status as never } : {};
  const [items, total] = await Promise.all([
    prisma.supportTicket.findMany({ where, orderBy: { updatedAt: 'desc' }, ...paginate(query), include: { customer: { select: { name: true, email: true, phone: true } }, _count: { select: { messages: true } } } }),
    prisma.supportTicket.count({ where }),
  ]);
  return paged(items, total, query);
});

a.patch('/tickets/:id', { summary: 'Update ticket status, priority or assignee', permission: 'tickets.manage', params: idParams, body: z.object({ status: z.enum(['OPEN', 'IN_PROGRESS', 'WAITING_ON_CUSTOMER', 'RESOLVED', 'CLOSED']).optional(), priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).optional(), assignedToId: z.uuid().nullable().optional() }) }, ({ params, body }) =>
  prisma.supportTicket.update({ where: { id: params.id }, data: body }),
);

// ─────────────── Partners & inspections ───────────────

const partnerBody = z.object({ type: z.enum(['INSPECTION', 'FINANCE', 'INSURANCE']), name: z.string().min(2), logoUrl: z.url().optional(), email: z.email().optional(), phone: z.string().optional(), cityIds: z.array(z.uuid()).default([]), isActive: z.boolean().default(true) });
a.get('/partners', { summary: 'Service partners', permission: 'partners.manage' }, () => prisma.servicePartner.findMany({ include: { offers: true }, orderBy: { name: 'asc' } }));
a.post('/partners', { summary: 'Add partner', permission: 'partners.manage', body: partnerBody, status: 201 }, ({ body }) => prisma.servicePartner.create({ data: { ...body, slug: slugify(body.name) } }));
a.patch('/partners/:id', { summary: 'Update partner', permission: 'partners.manage', params: idParams, body: partnerBody.partial() }, ({ params, body }) => prisma.servicePartner.update({ where: { id: params.id }, data: body }));
a.post(
  '/partners/:id/offers',
  { summary: 'Add partner offer', permission: 'partners.manage', params: idParams, status: 201, body: z.object({ title: z.string(), interestRateMin: z.number().optional(), interestRateMax: z.number().optional(), maxTenureMonths: z.number().int().optional(), maxLtvPercent: z.number().optional(), processingFeePercent: z.number().optional(), premiumFrom: z.number().optional(), coverType: z.string().optional(), highlights: z.array(z.string()).default([]) }) },
  ({ params, body }) => {
    const { premiumFrom, ...rest } = body;
    return prisma.partnerOffer.create({ data: { ...rest, partnerId: params.id, premiumFromPaise: premiumFrom ? rupeesToPaise(premiumFrom) : null } });
  },
);
a.get('/partner-enquiries', { summary: 'Finance & insurance enquiries', permission: 'partners.manage', query: z.object({ type: z.enum(['FINANCE', 'INSURANCE']).optional(), status: z.string().optional() }) }, ({ query }) =>
  prisma.partnerEnquiry.findMany({ where: { ...(query.type ? { type: query.type } : {}), ...(query.status ? { status: query.status } : {}) }, include: { user: { select: { name: true, phone: true } }, partner: { select: { name: true } } }, orderBy: { createdAt: 'desc' }, take: 200 }),
);
a.patch('/partner-enquiries/:id', { summary: 'Update enquiry status / route to partner', permission: 'partners.manage', params: idParams, body: z.object({ status: z.enum(['NEW', 'SENT_TO_PARTNER', 'APPROVED', 'DECLINED', 'CLOSED']), partnerId: z.uuid().optional() }) }, ({ params, body }) =>
  prisma.partnerEnquiry.update({ where: { id: params.id }, data: body }),
);

a.get('/inspections', { summary: 'Inspection bookings', permission: 'inspections.manage', query: z.object({ status: z.enum(['REQUESTED', 'SCHEDULED', 'COMPLETED', 'CANCELLED']).optional() }) }, ({ query }) =>
  prisma.inspectionBooking.findMany({ where: query.status ? { status: query.status } : {}, include: { listing: { select: { title: true, slug: true } }, customer: { select: { name: true, phone: true } }, partner: { select: { name: true } }, report: { select: { id: true, isPublished: true } } }, orderBy: { slotAt: 'asc' }, take: 200 }),
);
a.patch('/inspections/:id', { summary: 'Schedule / update a booking', permission: 'inspections.manage', params: idParams, body: z.object({ status: z.enum(['REQUESTED', 'SCHEDULED', 'COMPLETED', 'CANCELLED']).optional(), slotAt: z.coerce.date().optional(), partnerId: z.uuid().optional() }) }, async ({ params, body }) => {
  const b = await prisma.inspectionBooking.update({ where: { id: params.id }, data: body });
  if (body.status === 'SCHEDULED') await notify(b.customerId, { template: 'inspection.scheduled', title: 'Inspection scheduled', body: `Your inspection is confirmed for ${b.slotAt.toLocaleString('en-IN')}.`, data: { url: '/account' }, channels: ['SMS'] });
  return b;
});
a.post(
  '/inspections/:id/report',
  {
    summary: 'Publish a digital inspection report',
    permission: 'inspections.manage',
    params: idParams,
    status: 201,
    body: z.object({
      inspectorName: z.string().min(2),
      overallScore: z.number().int().min(0).max(100),
      checklist: z.array(z.object({ section: z.string(), item: z.string(), condition: z.enum(['GOOD', 'FAIR', 'POOR']), note: z.string().optional() })).min(1),
      summary: z.string().min(10),
      photos: z.array(z.url()).default([]),
      isPublished: z.boolean().default(true),
    }),
  },
  async ({ params, body, me }) => {
    const report = await prisma.$transaction(async (tx) => {
      const r = await tx.inspectionReport.upsert({ where: { bookingId: params.id }, update: body, create: { ...body, bookingId: params.id } });
      await tx.inspectionBooking.update({ where: { id: params.id }, data: { status: 'COMPLETED' } });
      return r;
    });
    await audit({ actorId: me.id, action: 'inspection.report', entityType: 'InspectionReport', entityId: report.id });
    return report;
  },
);

// ─────────────── Advertising campaigns ───────────────

const campaignBody = z.object({ name: z.string().min(2), dealerId: z.uuid().optional(), brandId: z.uuid().optional(), placement: z.enum(['HOME_BANNER', 'SEARCH_TOP', 'MODEL_PAGE']), imageUrl: z.url(), targetUrl: z.string().min(1), cityIds: z.array(z.uuid()).default([]), budget: z.number().min(0).default(0), status: z.enum(['DRAFT', 'ACTIVE', 'PAUSED', 'ENDED']).default('DRAFT'), startsAt: z.coerce.date(), endsAt: z.coerce.date() });
const campaignData = ({ budget, ...c }: Partial<z.infer<typeof campaignBody>>) => ({ ...c, ...(budget !== undefined ? { budgetPaise: rupeesToPaise(budget) } : {}) });
a.get('/campaigns', { summary: 'Ad campaigns', permission: 'campaigns.manage' }, () => prisma.adCampaign.findMany({ orderBy: { createdAt: 'desc' }, include: { dealer: { select: { displayName: true } }, brand: { select: { name: true } } } }));
a.post('/campaigns', { summary: 'Create campaign', permission: 'campaigns.manage', body: campaignBody, status: 201 }, ({ body }) => prisma.adCampaign.create({ data: campaignData(body) as never }));
a.patch('/campaigns/:id', { summary: 'Update campaign', permission: 'campaigns.manage', params: idParams, body: campaignBody.partial() }, ({ params, body }) => prisma.adCampaign.update({ where: { id: params.id }, data: campaignData(body) }));

ads.get('/', { summary: 'Active ads for a placement (records impressions)', query: z.object({ placement: z.enum(['HOME_BANNER', 'SEARCH_TOP', 'MODEL_PAGE']), cityId: z.uuid().optional() }) }, async ({ query }) => {
  const now = new Date();
  const rows = await prisma.adCampaign.findMany({
    where: { placement: query.placement, status: 'ACTIVE', startsAt: { lte: now }, endsAt: { gte: now }, ...(query.cityId ? { OR: [{ cityIds: { has: query.cityId } }, { cityIds: { isEmpty: true } }] } : {}) },
    select: { id: true, name: true, imageUrl: true, targetUrl: true },
    take: 3,
  });
  if (rows.length) await prisma.adCampaign.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { impressions: { increment: 1 } } });
  return rows;
});
ads.post('/:id/click', { summary: 'Record an ad click', params: idParams, rateLimit: { max: 60, windowSec: 60 } }, async ({ params }) => {
  await prisma.adCampaign.updateMany({ where: { id: params.id }, data: { clicks: { increment: 1 } } });
});

// ─────────────── Settings & audit ───────────────

a.get('/settings', { summary: 'Marketplace configuration', permission: 'settings.write' }, () => allSettings());

a.put('/settings/:key', { summary: 'Update a setting', permission: 'settings.write', params: z.object({ key: z.string() }), body: z.object({ value: z.unknown() }) }, async ({ params, body, me }) => {
  if (!(params.key in SETTING_DEFAULTS)) throw badRequest('Unknown setting');
  const def = SETTING_DEFAULTS[params.key as SettingKey];
  if (typeof def !== typeof body.value) throw badRequest(`Expected a ${typeof def}`);
  if (params.key === 'compare.maxVehicles' && ((body.value as number) < 2 || (body.value as number) > 6)) throw badRequest('Compare limit must be between 2 and 6');
  if (params.key === 'inventory.newApprovalPolicy' && !['AUTO', 'MANUAL', 'TRUSTED_AUTO'].includes(body.value as string)) throw badRequest('Invalid policy');
  const before = await prisma.setting.findUnique({ where: { key: params.key } });
  const s = await prisma.setting.upsert({ where: { key: params.key }, update: { value: body.value as never, updatedById: me.id }, create: { key: params.key, value: body.value as never, updatedById: me.id } });
  clearSettingsCache();
  await audit({ actorId: me.id, action: 'settings.update', entityType: 'Setting', entityId: params.key, before: before?.value, after: body.value });
  return s;
});

a.get(
  '/audit',
  { summary: 'Audit log', permission: 'audit.read', query: pageQuery.extend({ entityType: z.string().optional(), entityId: z.string().optional(), actorId: z.uuid().optional(), action: z.string().optional() }) },
  async ({ query }) => {
    const where: Prisma.AuditLogWhereInput = {
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.action ? { action: { startsWith: query.action } } : {}),
    };
    const [items, total] = await Promise.all([prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, ...paginate(query) }), prisma.auditLog.count({ where })]);
    const actors = await prisma.user.findMany({ where: { id: { in: [...new Set(items.map((i) => i.actorId).filter(Boolean))] as string[] } }, select: { id: true, name: true, email: true } });
    return paged(items.map((i) => ({ ...i, actor: actors.find((u) => u.id === i.actorId) ?? null })), total, query);
  },
);

// ─────────────── Reports & analytics ───────────────

a.get('/reports/summary', { summary: 'Business reports for a date range', permission: 'reports.read', query: z.object({ from: z.coerce.date().optional(), to: z.coerce.date().optional() }) }, async ({ query }) => {
  const to = query.to ?? new Date();
  const from = query.from ?? new Date(to.getTime() - 30 * 86400_000);
  const daily = (table: string, col: string, extra = '') =>
    prisma.$queryRawUnsafe<Array<{ day: Date; count: bigint }>>(
      `SELECT date_trunc('day', ${col}) AS day, count(*) AS count FROM marketplace.${table} WHERE ${col} BETWEEN $1 AND $2 ${extra} GROUP BY 1 ORDER BY 1`,
      from,
      to,
    );
  const [signups, listings, leads, revenue, leadsByStatus, leadsByType, topModels, searches, funnel] = await Promise.all([
    daily('users', 'created_at'),
    daily('listings', 'published_at'),
    daily('leads', 'created_at'),
    prisma.$queryRaw<Array<{ day: Date; amount: bigint }>>`SELECT date_trunc('day', captured_at) AS day, sum(amount_paise - 0) AS amount FROM marketplace.payments WHERE captured_at BETWEEN ${from} AND ${to} AND status IN ('CAPTURED','PARTIALLY_REFUNDED','REFUNDED') GROUP BY 1 ORDER BY 1`,
    prisma.lead.groupBy({ by: ['status'], where: { createdAt: { gte: from, lte: to } }, _count: true }),
    prisma.lead.groupBy({ by: ['type'], where: { createdAt: { gte: from, lte: to } }, _count: true }),
    prisma.$queryRaw<Array<{ name: string; brand: string; leads: bigint }>>`SELECT m.name, b.name AS brand, count(*) AS leads FROM marketplace.leads l JOIN marketplace.models m ON m.id = l.model_id JOIN marketplace.brands b ON b.id = m.brand_id WHERE l.created_at BETWEEN ${from} AND ${to} GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 10`,
    prisma.analyticsEvent.count({ where: { name: 'search', createdAt: { gte: from, lte: to } } }),
    Promise.all([
      prisma.analyticsEvent.count({ where: { name: 'listing_view', createdAt: { gte: from, lte: to } } }),
      prisma.analyticsEvent.count({ where: { name: 'enquiry_start', createdAt: { gte: from, lte: to } } }),
      prisma.lead.count({ where: { createdAt: { gte: from, lte: to } } }),
      prisma.lead.count({ where: { createdAt: { gte: from, lte: to }, status: 'WON' } }),
    ]),
  ]);
  const n = (rows: Array<{ day: Date; count: bigint }>) => rows.map((r) => ({ day: r.day, count: Number(r.count) }));
  return {
    range: { from, to },
    signups: n(signups),
    listingsPublished: n(listings),
    leads: n(leads),
    revenue: revenue.map((r) => ({ day: r.day, amountPaise: Number(r.amount) })),
    leadsByStatus: leadsByStatus.map((s) => ({ status: s.status, count: s._count })),
    leadsByType: leadsByType.map((s) => ({ type: s.type, count: s._count })),
    topModels: topModels.map((m) => ({ ...m, leads: Number(m.leads) })),
    searches,
    funnel: { listingViews: funnel[0], enquiryStarts: funnel[1], leads: funnel[2], won: funnel[3] },
  };
});

a.get('/reports/export', { summary: 'CSV export (leads, payments or listings)', permission: 'reports.read', query: z.object({ type: z.enum(['leads', 'payments', 'listings']), from: z.coerce.date().optional(), to: z.coerce.date().optional() }) }, async ({ query, res, me }) => {
  const to = query.to ?? new Date();
  const from = query.from ?? new Date(to.getTime() - 30 * 86400_000);
  // Column order is fixed per export so an empty period still downloads a file with headers.
  const COLUMNS = {
    leads: ['id', 'createdAt', 'type', 'status', 'dealer', 'source'],
    payments: ['id', 'createdAt', 'dealer', 'purpose', 'status', 'taxable', 'tax', 'total', 'refunded', 'invoice'],
    listings: ['id', 'createdAt', 'title', 'type', 'sellerType', 'status', 'price', 'city', 'views'],
  } as const;
  const csv = (rows: Array<Record<string, unknown>>) => {
    const cols: readonly string[] = COLUMNS[query.type];
    const esc = (v: unknown) => {
      let s = v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : String(v);
      if (/^[=+\-@]/.test(s)) s = `'${s}`; // spreadsheet formula injection guard
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  };
  let rows: Array<Record<string, unknown>> = [];
  if (query.type === 'leads')
    rows = (await prisma.lead.findMany({ where: { createdAt: { gte: from, lte: to } }, include: { currentDealer: { select: { displayName: true } } } })).map((l) => ({ id: l.id, createdAt: l.createdAt, type: l.type, status: l.status, dealer: l.currentDealer?.displayName ?? '', source: l.source }));
  if (query.type === 'payments')
    rows = (await prisma.payment.findMany({ where: { createdAt: { gte: from, lte: to } }, include: { dealer: { select: { displayName: true } }, invoice: true } })).map((p) => ({ id: p.id, createdAt: p.createdAt, dealer: p.dealer.displayName, purpose: p.purpose, status: p.status, taxable: Number(p.amountPaise) / 100, tax: Number(p.taxPaise) / 100, total: Number(p.totalPaise) / 100, refunded: Number(p.refundedPaise) / 100, invoice: p.invoice?.number ?? '' }));
  if (query.type === 'listings')
    rows = (await prisma.listing.findMany({ where: { createdAt: { gte: from, lte: to } }, include: { city: { select: { name: true } } } })).map((l) => ({ id: l.id, createdAt: l.createdAt, title: l.title, type: l.type, sellerType: l.sellerType, status: l.status, price: Number(l.pricePaise) / 100, city: l.city.name, views: l.viewCount }));
  await audit({ actorId: me.id, action: 'report.export', entityType: 'Report', entityId: query.type });
  res.setHeader('content-type', 'text/csv');
  res.setHeader('content-disposition', `attachment; filename="${query.type}-${from.toISOString().slice(0, 10)}.csv"`);
  res.send(csv(rows));
});

// ─────────────── Privacy requests ───────────────

a.get('/privacy-requests', { summary: 'Customer privacy requests', permission: 'privacy.manage', query: z.object({ status: z.string().optional() }) }, ({ query }) =>
  prisma.privacyRequest.findMany({ where: query.status ? { status: query.status as never } : {}, include: { user: { select: { name: true, email: true, phone: true } } }, orderBy: { createdAt: 'asc' } }),
);

a.get('/privacy-requests/:id/export', { summary: 'Prepare a data export for a request', permission: 'privacy.manage', params: idParams }, async ({ params, me }) => {
  const r = await prisma.privacyRequest.findUnique({ where: { id: params.id } });
  if (!r) throw notFound('Request');
  await audit({ actorId: me.id, action: 'privacy.export_admin', entityType: 'PrivacyRequest', entityId: r.id });
  return exportUserData(r.userId);
});

a.post('/privacy-requests/:id/process', { summary: 'Complete (erasure anonymises the account) or reject', permission: 'privacy.manage', params: idParams, body: z.object({ action: z.enum(['COMPLETE', 'REJECT']), resolution: z.string().min(3).max(1000) }) }, async ({ params, body, me }) => {
  const r = await prisma.privacyRequest.findUnique({ where: { id: params.id } });
  if (!r) throw notFound('Request');
  if (r.status === 'COMPLETED' || r.status === 'REJECTED') throw conflict('Request already processed');
  if (body.action === 'COMPLETE' && r.type === 'DELETE') {
    const owner = await prisma.dealerMember.count({ where: { userId: r.userId, role: 'OWNER', dealer: { status: { in: ['VERIFIED', 'PENDING'] } } } });
    if (owner) throw conflict('Transfer or close the user’s dealerships before erasing the account');
    await anonymiseUser(r.userId, me.id);
  }
  const updated = await prisma.privacyRequest.update({ where: { id: r.id }, data: { status: body.action === 'COMPLETE' ? 'COMPLETED' : 'REJECTED', resolution: body.resolution, handledById: me.id, completedAt: new Date() } });
  await audit({ actorId: me.id, action: `privacy.${body.action.toLowerCase()}`, entityType: 'PrivacyRequest', entityId: r.id, after: body });
  return updated;
});
