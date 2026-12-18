import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { moduleRouter, idParams, pageQuery, paginate, paged } from '../lib/route.js';
import { conflict, forbidden, notFound } from '../lib/errors.js';
import { getSetting } from '../lib/settings.js';
import { audit } from '../lib/audit.js';
import { notify } from './notifications.js';
import { emi } from './pricing.js';

export const reviews = moduleRouter('/reviews', 'Reviews');
export const reports = moduleRouter('/reports', 'Reporting');
export const support = moduleRouter('/support', 'Support');
export const inspections = moduleRouter('/inspections', 'Inspections');
export const partners = moduleRouter('/partners', 'Finance & insurance');

// ─────────────── Reviews ───────────────

reviews.get(
  '/models/:modelId',
  { summary: 'Published reviews of a model', params: z.object({ modelId: z.uuid() }), query: pageQuery },
  async ({ params, query }) => {
    const where = { modelId: params.modelId, status: 'PUBLISHED' as const };
    const [items, total, agg, dist] = await Promise.all([
      prisma.modelReview.findMany({ where, orderBy: { createdAt: 'desc' }, ...paginate(query), include: { user: { select: { name: true } } } }),
      prisma.modelReview.count({ where }),
      prisma.modelReview.aggregate({ where, _avg: { rating: true } }),
      prisma.modelReview.groupBy({ by: ['rating'], where, _count: true }),
    ]);
    return {
      ...paged(items.map((r) => ({ ...r, user: { name: r.user.name?.split(' ')[0] ?? 'Customer' } })), total, query),
      average: agg._avg.rating,
      distribution: Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, dist.find((d) => d.rating === n)?._count ?? 0])),
    };
  },
);

const reviewBody = z.object({
  rating: z.number().int().min(1).max(5),
  title: z.string().min(3).max(120),
  body: z.string().min(30, 'Please write at least 30 characters').max(5000),
  ownership: z.enum(['OWNER', 'TEST_DRIVE', 'RENTAL']).optional(),
});

/** Rule 7: one review per customer per model — creating again updates the existing review. */
reviews.put('/models/:modelId', { summary: 'Write or update my review of a model', auth: 'required', params: z.object({ modelId: z.uuid() }), body: reviewBody }, async ({ params, body, me }) => {
  if (!(await prisma.model.count({ where: { id: params.modelId } }))) throw notFound('Model');
  const status = (await getSetting('reviews.autoPublish')) ? 'PUBLISHED' : 'PENDING';
  return prisma.modelReview.upsert({
    where: { userId_modelId: { userId: me.id, modelId: params.modelId } },
    update: { ...body, status },
    create: { ...body, status, userId: me.id, modelId: params.modelId },
  });
});

reviews.get('/mine', { summary: 'My reviews', auth: 'required' }, ({ me }) =>
  prisma.modelReview.findMany({ where: { userId: me.id }, include: { model: { select: { name: true, slug: true, brand: { select: { name: true, slug: true } } } } } }),
);

reviews.put(
  '/dealers/:dealerId',
  { summary: 'Rate a dealer (only after an enquiry with them)', auth: 'required', params: z.object({ dealerId: z.uuid() }), body: z.object({ rating: z.number().int().min(1).max(5), body: z.string().max(2000).optional() }) },
  async ({ params, body, me }) => {
    const interacted = await prisma.leadAssignment.count({ where: { dealerId: params.dealerId, lead: { customerId: me.id }, status: { in: ['ACCEPTED', 'COMPLETED'] } } });
    if (!interacted) throw forbidden('You can review a dealer after they have handled your enquiry');
    const status = (await getSetting('reviews.autoPublish')) ? 'PUBLISHED' : 'PENDING';
    const r = await prisma.dealerReview.upsert({
      where: { userId_dealerId: { userId: me.id, dealerId: params.dealerId } },
      update: { ...body, status },
      create: { ...body, status, userId: me.id, dealerId: params.dealerId },
    });
    if (status === 'PUBLISHED') await refreshDealerRating(params.dealerId);
    return r;
  },
);

export async function refreshDealerRating(dealerId: string) {
  const agg = await prisma.dealerReview.aggregate({ where: { dealerId, status: 'PUBLISHED' }, _avg: { rating: true }, _count: true });
  await prisma.dealer.update({ where: { id: dealerId }, data: { ratingAvg: agg._avg.rating ?? 0, ratingCount: agg._count } });
}

// ─────────────── Reporting ───────────────

reports.post(
  '/',
  {
    summary: 'Report a listing, review, dealer or user',
    auth: 'required',
    status: 201,
    rateLimit: { max: 20, windowSec: 3600, key: 'user' },
    body: z.object({
      targetType: z.enum(['LISTING', 'REVIEW', 'DEALER', 'USER']),
      targetId: z.uuid(),
      reason: z.enum(['FRAUD', 'WRONG_INFO', 'SOLD', 'SPAM', 'OFFENSIVE', 'OTHER']),
      details: z.string().max(1000).optional(),
    }),
  },
  async ({ body, me }) => {
    const dup = await prisma.report.findFirst({ where: { reporterId: me.id, targetType: body.targetType, targetId: body.targetId, status: 'OPEN' } });
    if (dup) return dup;
    return prisma.report.create({ data: { ...body, reporterId: me.id } });
  },
);

// ─────────────── Support tickets ───────────────

support.get('/tickets', { summary: 'My support tickets', auth: 'required' }, ({ me }) =>
  prisma.supportTicket.findMany({ where: { customerId: me.id }, orderBy: { updatedAt: 'desc' }, include: { _count: { select: { messages: true } } } }),
);

support.post(
  '/tickets',
  {
    summary: 'Open a support ticket',
    auth: 'required',
    status: 201,
    rateLimit: { max: 10, windowSec: 3600, key: 'user' },
    body: z.object({ subject: z.string().min(5).max(150), category: z.enum(['ACCOUNT', 'LISTING', 'DEALER', 'PAYMENT', 'OTHER']), message: z.string().min(10).max(5000) }),
  },
  ({ body, me }) =>
    prisma.supportTicket.create({
      data: { customerId: me.id, subject: body.subject, category: body.category, messages: { create: { authorId: me.id, body: body.message } } },
      include: { messages: true },
    }),
);

support.get('/tickets/:id', { summary: 'Ticket with messages', auth: 'required', params: idParams }, async ({ params, me }) => {
  const t = await prisma.supportTicket.findFirst({
    where: { id: params.id, ...(me.permissions.has('tickets.manage') || me.permissions.has('*') ? {} : { customerId: me.id }) },
    include: { messages: { orderBy: { createdAt: 'asc' }, include: { author: { select: { name: true } } } }, customer: { select: { name: true, email: true, phone: true } } },
  });
  if (!t) throw notFound('Ticket');
  return t;
});

support.post('/tickets/:id/messages', { summary: 'Reply on a ticket', auth: 'required', params: idParams, body: z.object({ body: z.string().min(1).max(5000) }), status: 201 }, async ({ params, body, me }) => {
  const staff = me.permissions.has('tickets.manage') || me.permissions.has('*');
  const t = await prisma.supportTicket.findFirst({ where: { id: params.id, ...(staff ? {} : { customerId: me.id }) } });
  if (!t) throw notFound('Ticket');
  if (t.status === 'CLOSED') throw conflict('This ticket is closed');
  const m = await prisma.ticketMessage.create({ data: { ticketId: t.id, authorId: me.id, body: body.body, isStaff: staff } });
  await prisma.supportTicket.update({ where: { id: t.id }, data: { status: staff ? 'WAITING_ON_CUSTOMER' : 'OPEN' } });
  if (staff) await notify(t.customerId, { template: 'support.reply', title: `Reply on “${t.subject}”`, body: body.body.slice(0, 140), data: { url: `/account/support/${t.id}` }, channels: ['EMAIL'] });
  return m;
});

// ─────────────── Inspections ───────────────

inspections.post(
  '/',
  {
    summary: 'Book a vehicle inspection',
    phoneVerified: true,
    status: 201,
    body: z.object({ listingId: z.uuid(), slotAt: z.coerce.date().refine((d) => d > new Date(), 'Pick a future slot'), address: z.string().min(10).max(300) }),
  },
  async ({ body, me }) => {
    const listing = await prisma.listing.findFirst({ where: { id: body.listingId, status: 'ACTIVE', type: 'USED' } });
    if (!listing) throw notFound('Listing');
    const partner = await prisma.servicePartner.findFirst({ where: { type: 'INSPECTION', isActive: true, OR: [{ cityIds: { has: listing.cityId } }, { cityIds: { isEmpty: true } }] } });
    return prisma.inspectionBooking.create({ data: { listingId: listing.id, customerId: me.id, partnerId: partner?.id, slotAt: body.slotAt, address: body.address } });
  },
);

inspections.get('/mine', { summary: 'My inspection bookings', auth: 'required' }, ({ me }) =>
  prisma.inspectionBooking.findMany({ where: { customerId: me.id }, include: { listing: { select: { title: true, slug: true } }, partner: { select: { name: true } }, report: true }, orderBy: { slotAt: 'desc' } }),
);

inspections.get('/reports/:id', { summary: 'Inspection report (published, or own booking)', auth: 'optional', params: idParams }, async ({ params, user }) => {
  const r = await prisma.inspectionReport.findUnique({ where: { id: params.id }, include: { booking: { include: { listing: { select: { title: true, slug: true } } } } } });
  if (!r || (!r.isPublished && r.booking.customerId !== user?.id && !user?.permissions.has('inspections.manage'))) throw notFound('Report');
  return r;
});

// ─────────────── Finance & insurance partners ───────────────

partners.get(
  '/offers',
  { summary: 'Compare finance or insurance partner offers', query: z.object({ type: z.enum(['FINANCE', 'INSURANCE']), cityId: z.uuid().optional(), loanAmount: z.coerce.number().positive().optional(), tenureMonths: z.coerce.number().int().min(12).max(96).default(60) }) },
  async ({ query }) => {
    const offers = await prisma.partnerOffer.findMany({
      where: { isActive: true, partner: { type: query.type, isActive: true, ...(query.cityId ? { OR: [{ cityIds: { has: query.cityId } }, { cityIds: { isEmpty: true } }] } : {}) } },
      include: { partner: { select: { id: true, name: true, slug: true, logoUrl: true } } },
    });
    const enriched = offers.map((o) => ({
      ...o,
      indicativeEmiPaise: query.type === 'FINANCE' && query.loanAmount && o.interestRateMin !== null ? emi(query.loanAmount * 100, o.interestRateMin, Math.min(query.tenureMonths, o.maxTenureMonths ?? 96)).emiPaise : null,
    }));
    enriched.sort((a, b) => (query.type === 'FINANCE' ? (a.interestRateMin ?? 99) - (b.interestRateMin ?? 99) : Number((a.premiumFromPaise ?? 0n) - (b.premiumFromPaise ?? 0n))));
    return { items: enriched, kind: 'ESTIMATE', disclaimer: 'Rates are indicative and subject to the partner’s approval.' };
  },
);

partners.post(
  '/enquiries',
  {
    summary: 'Request a finance or insurance quote (explicit consent to share details with the partner)',
    phoneVerified: true,
    status: 201,
    rateLimit: { max: 10, windowSec: 3600, key: 'user' },
    body: z.object({
      type: z.enum(['FINANCE', 'INSURANCE']),
      partnerId: z.uuid().optional(),
      listingId: z.uuid().optional(),
      details: z.object({
        loanAmount: z.number().positive().optional(),
        tenureMonths: z.number().int().optional(),
        monthlyIncome: z.number().positive().optional(),
        employment: z.enum(['SALARIED', 'SELF_EMPLOYED']).optional(),
        vehicleValue: z.number().positive().optional(),
        registrationYear: z.number().int().optional(),
        previousClaims: z.boolean().optional(),
      }),
      consent: z.literal(true, { error: 'Consent is required to share your details with the partner' }),
    }),
  },
  async ({ body, me, meta }) => {
    await prisma.consent.create({ data: { userId: me.id, purpose: 'PARTNER_SHARING', granted: true, version: body.partnerId ?? body.type, ip: meta.ip } });
    const e = await prisma.partnerEnquiry.create({ data: { type: body.type, userId: me.id, partnerId: body.partnerId, listingId: body.listingId, details: body.details, consentAt: new Date() } });
    await audit({ actorId: me.id, action: 'partner.enquiry', entityType: 'PartnerEnquiry', entityId: e.id, after: { type: body.type, partnerId: body.partnerId } });
    return e;
  },
);

partners.get('/enquiries/mine', { summary: 'My finance/insurance enquiries', auth: 'required' }, ({ me }) =>
  prisma.partnerEnquiry.findMany({ where: { userId: me.id }, include: { partner: { select: { name: true } } }, orderBy: { createdAt: 'desc' } }),
);
