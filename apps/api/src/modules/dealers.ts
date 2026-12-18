import { z } from 'zod';
import { DocumentType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { moduleRouter, idParams, zRupees } from '../lib/route.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import { clearAuthCache } from '../lib/auth.js';
import { DEALER_PERMISSIONS } from '../lib/dealerAccess.js';
import { normalizeIndianPhone, rupeesToPaise, slugify, uniqueSlug } from '../lib/util.js';
import { docUpload, listingCardSelect, storeDocument, toCard } from './listingService.js';
import { walletSummary } from './wallet.js';
import { startFreePlan } from './billing.js';

export const dealersPublic = moduleRouter('/dealers', 'Dealers');
export const dealerPortal = moduleRouter('/dealer', 'Dealer portal');

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;
const zPhone = z.string().transform((v, ctx) => {
  const p = normalizeIndianPhone(v);
  if (!p) ctx.addIssue({ code: 'custom', message: 'Invalid mobile number' });
  return p ?? '';
});

// ─────────────── Public ───────────────

dealersPublic.get(
  '/',
  { summary: 'Find verified dealers', query: z.object({ city: z.string().optional(), brand: z.string().optional(), q: z.string().max(80).optional() }) },
  async ({ query }) => {
    const rows = await prisma.dealer.findMany({
      where: {
        status: 'VERIFIED',
        ...(query.city ? { branches: { some: { city: { slug: query.city }, isActive: true } } } : {}),
        ...(query.brand ? { brandsSold: { has: query.brand } } : {}),
        ...(query.q ? { displayName: { contains: query.q, mode: 'insensitive' } } : {}),
      },
      select: {
        id: true, displayName: true, slug: true, logoUrl: true, ratingAvg: true, ratingCount: true, brandsSold: true,
        branches: { where: { isActive: true }, select: { name: true, city: { select: { name: true, slug: true } } } },
        _count: { select: { listings: { where: { status: 'ACTIVE' } } } },
      },
      orderBy: [{ ratingAvg: 'desc' }, { displayName: 'asc' }],
      take: 100,
    });
    return rows.map(({ _count, ...d }) => ({ ...d, activeListings: _count.listings }));
  },
);

dealersPublic.get('/:slug', { summary: 'Dealer profile with branches, reviews and stock', params: z.object({ slug: z.string() }) }, async ({ params }) => {
  const d = await prisma.dealer.findFirst({
    where: { slug: params.slug, status: 'VERIFIED' },
    select: {
      id: true, displayName: true, slug: true, description: true, logoUrl: true, phone: true, whatsapp: true, website: true, email: true,
      brandsSold: true, ratingAvg: true, ratingCount: true, verifiedAt: true, createdAt: true,
      branches: { where: { isActive: true }, include: { city: { select: { name: true, slug: true } } } },
      reviews: { where: { status: 'PUBLISHED' }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, rating: true, body: true, dealerReply: true, createdAt: true, user: { select: { name: true } } } },
      offers: { where: { isActive: true, validTo: { gte: new Date() } }, include: { model: { select: { name: true, slug: true } } } },
    },
  });
  if (!d) throw notFound('Dealer');
  const listings = await prisma.listing.findMany({ where: { dealerId: d.id, status: 'ACTIVE' }, select: listingCardSelect, orderBy: { publishedAt: 'desc' }, take: 24 });
  return { ...d, reviews: d.reviews.map((r) => ({ ...r, user: { name: r.user.name?.split(' ')[0] ?? 'Customer' } })), listings: listings.map(toCard) };
});

// ─────────────── Onboarding ───────────────

const branchBody = z.object({
  name: z.string().min(2).max(100),
  address: z.string().min(5).max(300),
  cityId: z.uuid(),
  pincode: z.string().regex(/^\d{6}$/),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  phone: zPhone.optional(),
  whatsapp: zPhone.optional(),
  hours: z.string().max(120).optional(),
  isPrimary: z.boolean().default(false),
});

async function branchCoords(b: { cityId: string; pincode: string; lat?: number; lng?: number }) {
  if (b.lat !== undefined && b.lng !== undefined) return { lat: b.lat, lng: b.lng };
  const pin = await prisma.pincode.findUnique({ where: { code: b.pincode } });
  if (pin) return { lat: pin.lat, lng: pin.lng };
  const city = await prisma.city.findUnique({ where: { id: b.cityId } });
  if (!city) throw badRequest('Unknown city');
  return { lat: city.lat, lng: city.lng };
}

dealerPortal.post(
  '/register',
  {
    summary: 'Register a dealership (you become its owner; verification required)',
    auth: 'required',
    status: 201,
    rateLimit: { max: 5, windowSec: 3600, key: 'user' },
    body: z.object({
      legalName: z.string().min(3).max(150),
      displayName: z.string().min(2).max(100),
      gstin: z.string().toUpperCase().regex(GSTIN, 'Invalid GSTIN').optional(),
      pan: z.string().toUpperCase().regex(PAN, 'Invalid PAN').optional(),
      stateCode: z.string().length(2),
      phone: zPhone,
      whatsapp: zPhone.optional(),
      email: z.email().optional(),
      website: z.url().optional(),
      description: z.string().max(3000).optional(),
      brandsSold: z.array(z.string()).default([]),
      branch: branchBody,
    }),
  },
  async ({ body, me, meta }) => {
    if (body.gstin && (await prisma.dealer.findUnique({ where: { gstin: body.gstin } }))) throw conflict('A dealership with this GSTIN is already registered', 'GSTIN_TAKEN');
    if (body.gstin && body.gstin.slice(0, 2) && !(await prisma.state.findUnique({ where: { code: body.stateCode } }))) throw badRequest('Unknown state');
    const { branch, ...d } = body;
    const coords = await branchCoords(branch);
    const dealer = await prisma.$transaction(async (tx) => {
      const created = await tx.dealer.create({ data: { ...d, slug: uniqueSlug(d.displayName), status: 'PENDING' } });
      const b = await tx.dealerBranch.create({ data: { ...branch, ...coords, isPrimary: true, dealerId: created.id } });
      await tx.dealerMember.create({ data: { dealerId: created.id, userId: me.id, role: 'OWNER', branchId: null } });
      await tx.wallet.create({ data: { dealerId: created.id } });
      await tx.dealerPerformance.create({ data: { dealerId: created.id } });
      const role = await tx.role.findUnique({ where: { key: 'DEALER' } });
      if (role) await tx.userRole.upsert({ where: { userId_roleId: { userId: me.id, roleId: role.id } }, update: {}, create: { userId: me.id, roleId: role.id } });
      return { ...created, branches: [b] };
    });
    await startFreePlan(dealer.id);
    clearAuthCache(me.id);
    await audit({ actorId: me.id, action: 'dealer.register', entityType: 'Dealer', entityId: dealer.id, after: dealer, ip: meta.ip });
    return dealer;
  },
);

// ─────────────── Profile & verification documents ───────────────

dealerPortal.get('/profile', { summary: 'My dealership profile', dealer: true }, ({ dealer }) =>
  prisma.dealer.findUniqueOrThrow({ where: { id: dealer.dealerId }, include: { branches: { include: { city: true } }, documents: { select: { id: true, type: true, status: true, originalName: true, reviewNote: true, createdAt: true } } } }),
);

dealerPortal.patch(
  '/profile',
  {
    summary: 'Update dealership profile (legal identity is locked after verification)',
    dealer: 'profile.write',
    body: z.object({
      displayName: z.string().min(2).max(100).optional(),
      legalName: z.string().min(3).max(150).optional(),
      gstin: z.string().toUpperCase().regex(GSTIN).optional(),
      pan: z.string().toUpperCase().regex(PAN).optional(),
      phone: zPhone.optional(),
      whatsapp: zPhone.optional(),
      email: z.email().optional(),
      website: z.url().optional().nullable(),
      description: z.string().max(3000).optional(),
      logoUrl: z.url().optional().nullable(),
      brandsSold: z.array(z.string()).optional(),
      acceptsLeads: z.boolean().optional(),
    }),
  },
  async ({ dealer, body, me, meta }) => {
    const before = await prisma.dealer.findUniqueOrThrow({ where: { id: dealer.dealerId } });
    if (before.status === 'VERIFIED' && (body.legalName || body.gstin || body.pan)) throw forbidden('Contact support to change the legal name, GSTIN or PAN of a verified dealership');
    const after = await prisma.dealer.update({ where: { id: dealer.dealerId }, data: body });
    await audit({ actorId: me.id, action: 'dealer.update', entityType: 'Dealer', entityId: dealer.dealerId, before, after, ip: meta.ip });
    return after;
  },
);

dealerPortal.post(
  '/documents',
  { summary: 'Upload a verification document (GST certificate, PAN, trade licence…)', dealer: 'profile.write', upload: docUpload, query: z.object({ type: z.enum(DocumentType) }), status: 201 },
  async ({ dealer, files, query, me }) => storeDocument(me.id, files[0], query.type, { dealerId: dealer.dealerId }),
);

// ─────────────── Branches ───────────────

dealerPortal.get('/branches', { summary: 'Branches', dealer: true }, ({ dealer }) =>
  prisma.dealerBranch.findMany({ where: { dealerId: dealer.dealerId }, include: { city: true }, orderBy: [{ isPrimary: 'desc' }, { name: 'asc' }] }),
);

dealerPortal.post('/branches', { summary: 'Add a branch', dealer: 'branches.manage', body: branchBody, status: 201 }, async ({ dealer, body, me }) => {
  const b = await prisma.dealerBranch.create({ data: { ...body, ...(await branchCoords(body)), dealerId: dealer.dealerId, isPrimary: false } });
  await audit({ actorId: me.id, action: 'dealer.branch_create', entityType: 'DealerBranch', entityId: b.id, after: b });
  return b;
});

dealerPortal.patch('/branches/:id', { summary: 'Update a branch', dealer: 'branches.manage', params: idParams, body: branchBody.partial().extend({ isActive: z.boolean().optional() }) }, async ({ dealer, params, body, me }) => {
  const before = await prisma.dealerBranch.findFirst({ where: { id: params.id, dealerId: dealer.dealerId } });
  if (!before) throw notFound('Branch');
  const coords = body.pincode || body.cityId || body.lat ? await branchCoords({ cityId: body.cityId ?? before.cityId, pincode: body.pincode ?? before.pincode, lat: body.lat, lng: body.lng }) : {};
  const after = await prisma.$transaction(async (tx) => {
    if (body.isPrimary) await tx.dealerBranch.updateMany({ where: { dealerId: dealer.dealerId }, data: { isPrimary: false } });
    return tx.dealerBranch.update({ where: { id: params.id }, data: { ...body, ...coords } });
  });
  await audit({ actorId: me.id, action: 'dealer.branch_update', entityType: 'DealerBranch', entityId: params.id, before, after });
  return after;
});

// ─────────────── Staff ───────────────

const staffBody = z.object({
  role: z.enum(['MANAGER', 'SALES']),
  branchId: z.uuid().nullable().optional(),
  permissions: z.array(z.enum(DEALER_PERMISSIONS)).default([]),
});

dealerPortal.get('/staff', { summary: 'Staff accounts', dealer: 'staff.manage' }, ({ dealer }) =>
  prisma.dealerMember.findMany({
    where: { dealerId: dealer.dealerId },
    include: { user: { select: { id: true, name: true, email: true, phone: true, lastLoginAt: true } }, branch: { select: { name: true } } },
    orderBy: { createdAt: 'asc' },
  }),
);

dealerPortal.post(
  '/staff',
  {
    summary: 'Add a staff member by mobile or email (account is created if needed)',
    dealer: 'staff.manage',
    status: 201,
    body: staffBody.extend({ name: z.string().min(2).max(100), phone: zPhone.optional(), email: z.email().optional() }).refine((b) => b.phone || b.email, 'Mobile or email is required'),
  },
  async ({ dealer, body, me }) => {
    const sub = await prisma.subscription.findFirst({ where: { dealerId: dealer.dealerId, status: 'ACTIVE' }, include: { plan: true } });
    const count = await prisma.dealerMember.count({ where: { dealerId: dealer.dealerId, isActive: true } });
    if (count >= (sub?.plan.maxStaff ?? 2)) throw forbidden('Your plan does not allow more staff accounts', 'PLAN_LIMIT');
    if (body.branchId && !(await prisma.dealerBranch.count({ where: { id: body.branchId, dealerId: dealer.dealerId } }))) throw badRequest('Unknown branch');
    const email = body.email?.toLowerCase();
    let user = (body.phone && (await prisma.user.findUnique({ where: { phone: body.phone } }))) || (email && (await prisma.user.findUnique({ where: { email } }))) || null;
    if (!user) {
      user = await prisma.user.create({ data: { name: body.name, phone: body.phone, email } });
      const customer = await prisma.role.findUnique({ where: { key: 'CUSTOMER' } });
      if (customer) await prisma.userRole.create({ data: { userId: user.id, roleId: customer.id } });
    }
    const role = await prisma.role.findUnique({ where: { key: 'DEALER' } });
    if (role) await prisma.userRole.upsert({ where: { userId_roleId: { userId: user.id, roleId: role.id } }, update: {}, create: { userId: user.id, roleId: role.id } });
    const m = await prisma.dealerMember
      .create({ data: { dealerId: dealer.dealerId, userId: user.id, role: body.role, branchId: body.branchId ?? null, permissions: body.permissions } })
      .catch(() => {
        throw conflict('This person is already a member of your dealership');
      });
    clearAuthCache(user.id);
    await audit({ actorId: me.id, action: 'dealer.staff_add', entityType: 'DealerMember', entityId: m.id, after: { userId: user.id, role: body.role } });
    return m;
  },
);

dealerPortal.patch('/staff/:id', { summary: 'Change staff role, branch or permissions', dealer: 'staff.manage', params: idParams, body: staffBody.partial().extend({ isActive: z.boolean().optional() }) }, async ({ dealer, params, body, me }) => {
  const m = await prisma.dealerMember.findFirst({ where: { id: params.id, dealerId: dealer.dealerId } });
  if (!m) throw notFound('Staff member');
  if (m.role === 'OWNER') throw forbidden('The owner cannot be changed');
  const after = await prisma.dealerMember.update({ where: { id: m.id }, data: body });
  clearAuthCache(m.userId);
  await audit({ actorId: me.id, action: 'dealer.staff_update', entityType: 'DealerMember', entityId: m.id, before: m, after });
  return after;
});

dealerPortal.delete('/staff/:id', { summary: 'Remove a staff member', dealer: 'staff.manage', params: idParams }, async ({ dealer, params, me }) => {
  const m = await prisma.dealerMember.findFirst({ where: { id: params.id, dealerId: dealer.dealerId } });
  if (!m) throw notFound('Staff member');
  if (m.role === 'OWNER') throw forbidden('The owner cannot be removed');
  await prisma.dealerMember.delete({ where: { id: m.id } });
  clearAuthCache(m.userId);
  await audit({ actorId: me.id, action: 'dealer.staff_remove', entityType: 'DealerMember', entityId: m.id, before: m });
});

// ─────────────── Offers ───────────────

const offerBody = z.object({
  modelId: z.uuid().optional(),
  variantId: z.uuid().optional(),
  title: z.string().min(3).max(120),
  description: z.string().max(1000).optional(),
  discount: zRupees,
  validFrom: z.coerce.date(),
  validTo: z.coerce.date(),
  isActive: z.boolean().default(true),
});

dealerPortal.get('/offers', { summary: 'My offers and discounts', dealer: true }, ({ dealer }) =>
  prisma.dealerOffer.findMany({ where: { dealerId: dealer.dealerId }, include: { model: { select: { name: true } }, variant: { select: { name: true } } }, orderBy: { validTo: 'desc' } }),
);

dealerPortal.post('/offers', { summary: 'Publish an offer', dealer: 'offers.write', body: offerBody.refine((b) => b.validTo > b.validFrom, 'End date must be after start date'), status: 201 }, async ({ dealer, body }) => {
  const { discount, ...rest } = body;
  if (!rest.modelId && rest.variantId) {
    const v = await prisma.variant.findUnique({ where: { id: rest.variantId }, include: { generation: true } });
    rest.modelId = v?.generation.modelId;
  }
  return prisma.dealerOffer.create({ data: { ...rest, discountPaise: rupeesToPaise(discount), dealerId: dealer.dealerId } });
});

dealerPortal.patch('/offers/:id', { summary: 'Update an offer', dealer: 'offers.write', params: idParams, body: offerBody.partial() }, async ({ dealer, params, body }) => {
  const { discount, ...rest } = body;
  const res = await prisma.dealerOffer.updateMany({ where: { id: params.id, dealerId: dealer.dealerId }, data: { ...rest, ...(discount ? { discountPaise: rupeesToPaise(discount) } : {}) } });
  if (!res.count) throw notFound('Offer');
  return prisma.dealerOffer.findUnique({ where: { id: params.id } });
});

// ─────────────── Reviews ───────────────

dealerPortal.get('/reviews', { summary: 'Reviews of my dealership', dealer: true }, ({ dealer }) =>
  prisma.dealerReview.findMany({ where: { dealerId: dealer.dealerId, status: 'PUBLISHED' }, orderBy: { createdAt: 'desc' }, include: { user: { select: { name: true } } } }),
);

dealerPortal.post('/reviews/:id/reply', { summary: 'Reply publicly to a review', dealer: 'reviews.reply', params: idParams, body: z.object({ reply: z.string().min(2).max(1000) }) }, async ({ dealer, params, body }) => {
  const res = await prisma.dealerReview.updateMany({ where: { id: params.id, dealerId: dealer.dealerId }, data: { dealerReply: body.reply } });
  if (!res.count) throw notFound('Review');
});

// ─────────────── Dashboard ───────────────

dealerPortal.get('/dashboard', { summary: 'Dealer dashboard KPIs', dealer: true }, async ({ dealer }) => {
  const since = new Date(Date.now() - 30 * 86400_000);
  const [d, listingsByStatus, leadsByStatus, leads30, views30, topListings, subscription, wallet, perf] = await Promise.all([
    prisma.dealer.findUniqueOrThrow({ where: { id: dealer.dealerId }, select: { displayName: true, status: true, rejectionReason: true, ratingAvg: true, ratingCount: true } }),
    prisma.listing.groupBy({ by: ['status'], where: { dealerId: dealer.dealerId }, _count: true }),
    prisma.lead.groupBy({ by: ['status'], where: { currentDealerId: dealer.dealerId }, _count: true }),
    prisma.leadAssignment.count({ where: { dealerId: dealer.dealerId, assignedAt: { gte: since } } }),
    prisma.listingView.count({ where: { listing: { dealerId: dealer.dealerId }, createdAt: { gte: since } } }),
    prisma.listing.findMany({ where: { dealerId: dealer.dealerId, status: 'ACTIVE' }, orderBy: { viewCount: 'desc' }, take: 5, select: { id: true, title: true, slug: true, viewCount: true, _count: { select: { leads: true, favourites: true } } } }),
    prisma.subscription.findFirst({ where: { dealerId: dealer.dealerId, status: { in: ['ACTIVE', 'PENDING_PAYMENT', 'PAST_DUE'] } }, include: { plan: true }, orderBy: { createdAt: 'desc' } }),
    walletSummary(dealer.dealerId),
    prisma.dealerPerformance.findUnique({ where: { dealerId: dealer.dealerId } }),
  ]);
  return {
    dealer: d,
    role: dealer.role,
    permissions: [...dealer.permissions],
    listings: Object.fromEntries(listingsByStatus.map((s) => [s.status, s._count])),
    leads: Object.fromEntries(leadsByStatus.map((s) => [s.status, s._count])),
    last30Days: { leads: leads30, views: views30 },
    topListings,
    subscription,
    wallet,
    performance: perf,
  };
});

export { slugify };
