import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { moduleRouter, idParams, pageQuery, paginate, paged } from '../lib/route.js';
import { conflict, notFound } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import { acceptLead, createLead, dealerLeadView, declineLead, updateLeadStatus } from './leadService.js';

export const leads = moduleRouter('/leads', 'Leads');
export const dealerLeads = moduleRouter('/dealer/leads', 'Dealer leads & CRM');

// ─────────────── Customer ───────────────

leads.post(
  '/',
  {
    summary: 'Send an enquiry, best-offer, test-drive or callback request (verified mobile required)',
    phoneVerified: true,
    status: 201,
    rateLimit: { max: 20, windowSec: 3600, key: 'user' },
    body: z
      .object({
        type: z.enum(['ENQUIRY', 'BEST_OFFER', 'TEST_DRIVE', 'CALLBACK']),
        listingId: z.uuid().optional(),
        modelId: z.uuid().optional(),
        cityId: z.uuid().optional(),
        name: z.string().min(2).max(100).optional(),
        email: z.email().optional(),
        message: z.string().max(1000).optional(),
        preferredAt: z.coerce.date().optional(),
      })
      .refine((b) => b.listingId || b.modelId, 'Choose a vehicle')
      .refine((b) => b.type !== 'TEST_DRIVE' || (b.preferredAt && b.preferredAt > new Date()), 'Pick a future test-drive slot'),
  },
  async ({ body, me }) => {
    const { lead, duplicate } = await createLead({ ...body, customerId: me.id, name: body.name ?? me.name ?? 'Customer', phone: me.phone!, email: body.email ?? me.email });
    return { id: lead.id, status: lead.status, duplicate };
  },
);

leads.get('/mine', { summary: 'My enquiries and their status', auth: 'required', query: pageQuery }, async ({ me, query }) => {
  const where = { customerId: me.id };
  const [items, total] = await Promise.all([
    prisma.lead.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...paginate(query),
      include: {
        listing: { select: { title: true, slug: true, photos: { take: 1, select: { url: true } } } },
        model: { select: { name: true, slug: true, brand: { select: { name: true, slug: true } } } },
        currentDealer: { select: { displayName: true, slug: true, phone: true } },
      },
    }),
    prisma.lead.count({ where }),
  ]);
  return paged(items, total, query);
});

leads.get('/received', { summary: 'Enquiries received on my private listings', auth: 'required', query: pageQuery }, async ({ me, query }) => {
  const where = { sellerUserId: me.id };
  const [items, total] = await Promise.all([
    prisma.lead.findMany({ where, orderBy: { createdAt: 'desc' }, ...paginate(query), include: { listing: { select: { title: true, slug: true } } } }),
    prisma.lead.count({ where }),
  ]);
  return paged(items, total, query);
});

leads.post(
  '/received/:id/status',
  { summary: 'Update an enquiry on my private listing', auth: 'required', params: idParams, body: z.object({ status: z.enum(['CONTACTED', 'WON', 'LOST', 'CLOSED']) }) },
  async ({ me, params, body }) => {
    const res = await prisma.lead.updateMany({ where: { id: params.id, sellerUserId: me.id }, data: { status: body.status } });
    if (!res.count) throw notFound('Lead');
  },
);

// ─────────────── Dealer CRM ───────────────

const dealerLeadQuery = pageQuery.extend({
  status: z.enum(['ASSIGNED', 'ACCEPTED', 'CONTACTED', 'FOLLOW_UP', 'WON', 'LOST', 'CLOSED']).optional(),
  type: z.enum(['ENQUIRY', 'BEST_OFFER', 'TEST_DRIVE', 'CALLBACK', 'FINANCE', 'INSURANCE']).optional(),
  q: z.string().max(80).optional(),
});

dealerLeads.get('/', { summary: 'Leads assigned to my dealership', dealer: 'leads.read', query: dealerLeadQuery }, async ({ dealer, query }) => {
  const where = {
    currentDealerId: dealer.dealerId,
    ...(query.status ? { status: query.status } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.q ? { OR: [{ name: { contains: query.q, mode: 'insensitive' as const } }, { phone: { contains: query.q } }] } : {}),
    ...(dealer.branchId ? { listing: { branchId: dealer.branchId } } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.lead.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      ...paginate(query),
      include: {
        listing: { select: { title: true, slug: true } },
        model: { select: { name: true, brand: { select: { name: true } } } },
        assignments: { where: { dealerId: dealer.dealerId }, orderBy: { assignedAt: 'desc' }, take: 1 },
        activities: { where: { type: 'FOLLOW_UP', doneAt: null }, orderBy: { dueAt: 'asc' }, take: 1 },
      },
    }),
    prisma.lead.count({ where }),
  ]);
  const items = rows.map((l) => {
    const a = l.assignments[0];
    return { ...dealerLeadView(l, a?.status === 'ACCEPTED' || a?.status === 'COMPLETED'), assignment: a, nextFollowUp: l.activities[0] ?? null };
  });
  return paged(items, total, query);
});

dealerLeads.get('/summary', { summary: 'Lead pipeline counts and due follow-ups', dealer: 'leads.read' }, async ({ dealer }) => {
  const [byStatus, dueToday, awaiting] = await Promise.all([
    prisma.lead.groupBy({ by: ['status'], where: { currentDealerId: dealer.dealerId }, _count: true }),
    prisma.leadActivity.count({ where: { type: 'FOLLOW_UP', doneAt: null, dueAt: { lte: new Date(new Date().setHours(23, 59, 59, 999)) }, lead: { currentDealerId: dealer.dealerId } } }),
    prisma.leadAssignment.findMany({ where: { dealerId: dealer.dealerId, status: 'ACTIVE' }, orderBy: { respondBy: 'asc' }, select: { leadId: true, respondBy: true } }),
  ]);
  return { byStatus: Object.fromEntries(byStatus.map((s) => [s.status, s._count])), followUpsDue: dueToday, awaitingResponse: awaiting };
});

dealerLeads.get('/:id', { summary: 'Lead detail with activity timeline', dealer: 'leads.read', params: idParams }, async ({ dealer, params }) => {
  const l = await prisma.lead.findFirst({
    where: { id: params.id, assignments: { some: { dealerId: dealer.dealerId } } },
    include: {
      listing: { select: { id: true, title: true, slug: true, pricePaise: true } },
      model: { select: { name: true, brand: { select: { name: true } } } },
      city: { select: { name: true } },
      assignments: { where: { dealerId: dealer.dealerId }, orderBy: { assignedAt: 'desc' } },
      activities: { orderBy: { createdAt: 'desc' }, include: { actor: { select: { name: true } } } },
      disputes: { where: { dealerId: dealer.dealerId } },
    },
  });
  if (!l) throw notFound('Lead');
  const a = l.assignments[0];
  return dealerLeadView(l, a?.status === 'ACCEPTED' || a?.status === 'COMPLETED');
});

dealerLeads.post('/:id/accept', { summary: 'Accept a lead (reveals contact details)', dealer: 'leads.write', params: idParams }, async ({ dealer, params, me }) => {
  await acceptLead(params.id, dealer.dealerId, me.id);
  return { accepted: true };
});

dealerLeads.post('/:id/decline', { summary: 'Decline a lead (credits refunded, lead reassigned)', dealer: 'leads.write', params: idParams, body: z.object({ reason: z.string().min(3).max(300) }) }, async ({ dealer, params, me, body }) => {
  await declineLead(params.id, dealer.dealerId, me.id, body.reason);
});

dealerLeads.post(
  '/:id/status',
  { summary: 'Move lead through the pipeline', dealer: 'leads.write', params: idParams, body: z.object({ status: z.enum(['CONTACTED', 'FOLLOW_UP', 'WON', 'LOST']), note: z.string().max(1000).optional() }) },
  async ({ dealer, params, me, body }) => {
    await updateLeadStatus(params.id, dealer.dealerId, me.id, body.status, body.note);
  },
);

dealerLeads.post(
  '/:id/activities',
  {
    summary: 'Log a call/note or schedule a follow-up',
    dealer: 'leads.write',
    params: idParams,
    status: 201,
    body: z.object({ type: z.enum(['NOTE', 'CALL', 'WHATSAPP', 'FOLLOW_UP']), note: z.string().max(2000).optional(), dueAt: z.coerce.date().optional() }),
  },
  async ({ dealer, params, me, body }) => {
    const ok = await prisma.leadAssignment.count({ where: { leadId: params.id, dealerId: dealer.dealerId, status: { in: ['ACCEPTED', 'COMPLETED'] } } });
    if (!ok) throw conflict('Accept the lead first');
    return prisma.leadActivity.create({ data: { leadId: params.id, actorId: me.id, type: body.type, note: body.note, dueAt: body.type === 'FOLLOW_UP' ? body.dueAt : null } });
  },
);

dealerLeads.post('/:id/activities/:activityId/done', { summary: 'Complete a follow-up', dealer: 'leads.write', params: z.object({ id: z.uuid(), activityId: z.uuid() }) }, async ({ dealer, params }) => {
  const res = await prisma.leadActivity.updateMany({ where: { id: params.activityId, leadId: params.id, lead: { currentDealerId: dealer.dealerId } }, data: { doneAt: new Date() } });
  if (!res.count) throw notFound('Activity');
});

dealerLeads.post(
  '/:id/dispute',
  {
    summary: 'Dispute a lead (invalid, duplicate, spam…) for a credit refund',
    dealer: 'leads.write',
    params: idParams,
    status: 201,
    body: z.object({ reason: z.enum(['INVALID_CONTACT', 'DUPLICATE', 'SPAM', 'OUT_OF_AREA', 'OTHER']), details: z.string().max(1000).optional() }),
  },
  async ({ dealer, params, me, body }) => {
    const a = await prisma.leadAssignment.findFirst({ where: { leadId: params.id, dealerId: dealer.dealerId, creditsCharged: { gt: 0 } } });
    if (!a) throw conflict('Only paid leads can be disputed');
    if (a.assignedAt < new Date(Date.now() - 7 * 86400_000)) throw conflict('Disputes must be raised within 7 days');
    const d = await prisma.leadDispute.create({ data: { leadId: params.id, dealerId: dealer.dealerId, reason: body.reason, details: body.details } }).catch(() => {
      throw conflict('You have already disputed this lead');
    });
    await audit({ actorId: me.id, action: 'dispute.open', entityType: 'LeadDispute', entityId: d.id, after: body });
    return d;
  },
);
