import { Prisma, type LeadStatus, type LeadType } from '@prisma/client';
import { assessEnquiryVelocity } from './fraud.js';
import { prisma, type Tx } from '../lib/prisma.js';
import { conflict, notFound, unprocessable } from '../lib/errors.js';
import { getSetting } from '../lib/settings.js';
import { audit } from '../lib/audit.js';
import { haversineKm, maskPhone } from '../lib/util.js';
import { logger } from '../lib/logger.js';
import { creditWallet, debitWallet } from './wallet.js';
import { notify } from './notifications.js';

export interface CreateLeadInput {
  customerId: string;
  type: LeadType;
  listingId?: string;
  modelId?: string;
  cityId?: string;
  name: string;
  phone: string;
  email?: string | null;
  message?: string | null;
  preferredAt?: Date | null;
  source?: string;
}

/**
 * Create a lead and route it:
 *  - dealer listing  → that dealer (no credit charge: covered by their plan)
 *  - private listing → the individual seller
 *  - model enquiry   → automatic assignment to the best eligible dealer (charged in lead credits)
 */
export async function createLead(input: CreateLeadInput) {
  const listing = input.listingId
    ? await prisma.listing.findFirst({ where: { id: input.listingId, status: 'ACTIVE' }, include: { dealer: true } })
    : null;
  if (input.listingId && !listing) throw notFound('Listing');
  if (!listing && !input.modelId) throw unprocessable('A listing or a car model is required');
  if (listing?.dealer && listing.dealer.status !== 'VERIFIED') throw unprocessable('This dealer is not accepting enquiries');

  const modelId = listing?.modelId ?? input.modelId!;
  const dup = await prisma.lead.findFirst({
    where: {
      customerId: input.customerId,
      type: input.type,
      ...(listing ? { listingId: listing.id } : { modelId, listingId: null }),
      createdAt: { gt: new Date(Date.now() - 24 * 3600_000) },
      status: { notIn: ['CLOSED', 'LOST'] },
    },
  });
  if (dup) return { lead: dup, duplicate: true };

  const lead = await prisma.lead.create({
    data: {
      type: input.type,
      customerId: input.customerId,
      listingId: listing?.id,
      modelId,
      cityId: input.cityId ?? listing?.cityId,
      sellerUserId: listing?.sellerType === 'INDIVIDUAL' ? listing.sellerUserId : null,
      name: input.name,
      phone: input.phone,
      email: input.email,
      message: input.message,
      preferredAt: input.preferredAt,
      source: input.source ?? 'web',
      status: listing?.sellerType === 'INDIVIDUAL' ? 'ASSIGNED' : 'NEW',
    },
  });
  await prisma.leadActivity.create({ data: { leadId: lead.id, type: 'SYSTEM', note: `Lead created (${input.type})` } });

  if (listing?.sellerType === 'INDIVIDUAL') {
    await notify(listing.sellerUserId!, {
      template: 'lead.seller',
      title: 'New buyer enquiry',
      body: `${input.name} is interested in your ${listing.title}.`,
      data: { url: '/account/enquiries-received', leadId: lead.id },
      channels: ['SMS', 'WHATSAPP'],
    });
  } else if (listing?.dealerId) {
    await assignLead(lead.id, { dealerId: listing.dealerId, chargeCredits: false, reason: 'Listing owner' });
  } else {
    await assignLead(lead.id, {}).catch((err) => logger.warn({ err, leadId: lead.id }, 'auto-assignment failed'));
  }
  // Fraud monitoring: flag unusual enquiry bursts for review (never blocks the enquiry).
  if (lead.customerId) await assessEnquiryVelocity(lead.customerId).catch((err) => logger.warn({ err, leadId: lead.id }, 'enquiry risk check failed'));
  return { lead: await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } }), duplicate: false };
}

interface AssignOptions {
  dealerId?: string; // explicit (listing owner or admin override)
  byAdminId?: string;
  reason?: string;
  chargeCredits?: boolean;
}

async function lockLead(tx: Tx, leadId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM marketplace.leads WHERE id = ${leadId}::uuid FOR UPDATE`;
  if (!rows.length) throw notFound('Lead');
  return tx.lead.findUniqueOrThrow({ where: { id: leadId }, include: { assignments: true, city: true, model: { include: { brand: true } } } });
}

/** Dealers eligible to receive an auto-assigned lead, best first. */
export async function eligibleDealers(tx: Tx, lead: Awaited<ReturnType<typeof lockLead>>) {
  const credits = await getSetting('leads.creditsPerLead');
  const radiusKm = await getSetting('leads.radiusKm');
  const strategy = await getSetting('leads.assignmentStrategy');
  const tried = new Set(lead.assignments.map((a) => a.dealerId));
  const now = new Date();

  const candidates = await tx.dealer.findMany({
    where: {
      status: 'VERIFIED',
      acceptsLeads: true,
      id: { notIn: [...tried] },
      subscriptions: { some: { status: 'ACTIVE', currentPeriodEnd: { gt: now } } },
      wallet: { leadCredits: { gte: credits } },
      ...(lead.model
        ? { OR: [{ brandsSold: { has: lead.model.brand.slug } }, { listings: { some: { modelId: lead.model.id, status: 'ACTIVE' } } }] }
        : {}),
    },
    include: {
      branches: { where: { isActive: true } },
      performance: true,
      _count: { select: { leadAssignments: { where: { status: { in: ['ACTIVE', 'ACCEPTED'] } } } } },
      leadAssignments: { orderBy: { assignedAt: 'desc' }, take: 1, select: { assignedAt: true } },
    },
  });
  const nearby = candidates.filter(
    (d) => !lead.city || d.branches.some((b) => b.cityId === lead.cityId || haversineKm(lead.city!.lat, lead.city!.lng, b.lat, b.lng) <= radiusKm),
  );
  if (strategy === 'ROUND_ROBIN') {
    nearby.sort((a, b) => (a.leadAssignments[0]?.assignedAt.getTime() ?? 0) - (b.leadAssignments[0]?.assignedAt.getTime() ?? 0));
  } else {
    nearby.sort(
      (a, b) =>
        (b.performance?.score ?? 50) - (a.performance?.score ?? 50) ||
        a._count.leadAssignments - b._count.leadAssignments ||
        (a.leadAssignments[0]?.assignedAt.getTime() ?? 0) - (b.leadAssignments[0]?.assignedAt.getTime() ?? 0),
    );
  }
  return nearby;
}

/** Assign (or re-assign) a lead. Transaction-safe: row lock on the lead + partial unique index on active assignments. */
export async function assignLead(leadId: string, opts: AssignOptions) {
  const deadlineMin = await getSetting('leads.responseDeadlineMinutes');
  const credits = await getSetting('leads.creditsPerLead');
  const maxAttempts = await getSetting('leads.maxAssignmentAttempts');

  const result = await prisma
    .$transaction(
      async (tx) => {
        const lead = await lockLead(tx, leadId);
        const active = lead.assignments.find((a) => a.status === 'ACTIVE' || a.status === 'ACCEPTED');
        if (active && !opts.byAdminId) throw conflict('Lead already has an active dealer', 'LEAD_ALREADY_ASSIGNED');
        if (['WON', 'LOST', 'CLOSED'].includes(lead.status)) throw conflict('Lead is closed');

        if (active && opts.byAdminId) {
          await tx.leadAssignment.update({ where: { id: active.id }, data: { status: 'OVERRIDDEN', endedAt: new Date() } });
          if (active.creditsCharged > 0)
            await creditWallet(tx, active.dealerId, { currency: 'CREDIT', amount: BigInt(active.creditsCharged), type: 'LEAD_REFUND', referenceType: 'LeadAssignment', referenceId: active.id, description: 'Lead reassigned by admin', actorId: opts.byAdminId });
        }

        let dealerId = opts.dealerId;
        if (!dealerId) {
          if (lead.assignmentAttempts >= maxAttempts) {
            await tx.lead.update({ where: { id: lead.id }, data: { status: 'UNASSIGNED', currentDealerId: null } });
            await tx.leadActivity.create({ data: { leadId: lead.id, type: 'SYSTEM', note: `No dealer accepted after ${maxAttempts} attempts — needs manual assignment` } });
            return null;
          }
          const [best] = await eligibleDealers(tx, lead);
          if (!best) {
            await tx.lead.update({ where: { id: lead.id }, data: { status: 'UNASSIGNED', currentDealerId: null } });
            await tx.leadActivity.create({ data: { leadId: lead.id, type: 'SYSTEM', note: 'No eligible dealer found' } });
            return null;
          }
          dealerId = best.id;
        } else {
          const d = await tx.dealer.findUnique({ where: { id: dealerId } });
          if (!d || d.status !== 'VERIFIED') throw unprocessable('Leads can only be assigned to verified dealers', 'DEALER_NOT_VERIFIED');
        }

        const charge = opts.chargeCredits ?? !opts.dealerId;
        const assignment = await tx.leadAssignment.create({
          data: {
            leadId: lead.id,
            dealerId,
            status: 'ACTIVE',
            assignedById: opts.byAdminId ?? null,
            reason: opts.reason ?? (opts.dealerId ? 'Direct' : 'Automatic'),
            creditsCharged: charge ? credits : 0,
            respondBy: new Date(Date.now() + deadlineMin * 60_000),
          },
        });
        if (charge) {
          await debitWallet(tx, dealerId, { currency: 'CREDIT', amount: BigInt(credits), type: 'LEAD_CHARGE', referenceType: 'LeadAssignment', referenceId: assignment.id, description: `Lead ${lead.id.slice(0, 8)}` });
        }
        await tx.lead.update({ where: { id: lead.id }, data: { status: 'ASSIGNED', currentDealerId: dealerId, assignmentAttempts: { increment: 1 } } });
        await tx.leadActivity.create({ data: { leadId: lead.id, actorId: opts.byAdminId, type: 'SYSTEM', note: `Assigned to dealer (${assignment.reason})` } });
        await tx.dealerPerformance.upsert({ where: { dealerId }, update: { leadsAssigned: { increment: 1 } }, create: { dealerId, leadsAssigned: 1 } });
        return { assignment, lead };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15_000 },
    )
    .catch((err) => {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw conflict('Lead already has an active dealer', 'LEAD_ALREADY_ASSIGNED');
      throw err;
    });

  if (result) {
    if (opts.byAdminId) await audit({ actorId: opts.byAdminId, action: 'lead.override_assign', entityType: 'Lead', entityId: leadId, after: { dealerId: result.assignment.dealerId, reason: opts.reason } });
    await notifyDealer(result.assignment.dealerId, 'lead.assigned', 'New lead assigned', `${result.lead.type.replace('_', ' ').toLowerCase()} from ${result.lead.name}. Respond within ${deadlineMin} minutes.`, { url: `/dealer/leads/${leadId}`, leadId });
  }
  return result?.assignment ?? null;
}

async function notifyDealer(dealerId: string, template: string, title: string, body: string, data: Record<string, unknown>) {
  const members = await prisma.dealerMember.findMany({ where: { dealerId, isActive: true, role: { in: ['OWNER', 'MANAGER', 'SALES'] } } });
  for (const m of members) await notify(m.userId, { template, title, body, data, channels: ['PUSH', 'WHATSAPP'] });
}

async function activeAssignmentFor(leadId: string, dealerId: string) {
  const a = await prisma.leadAssignment.findFirst({ where: { leadId, dealerId, status: { in: ['ACTIVE', 'ACCEPTED'] } } });
  if (!a) throw notFound('Lead');
  return a;
}

export async function acceptLead(leadId: string, dealerId: string, actorId: string) {
  const a = await activeAssignmentFor(leadId, dealerId);
  if (a.status === 'ACCEPTED') return a;
  if (a.respondBy < new Date()) throw conflict('The response window for this lead has passed', 'LEAD_EXPIRED');
  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.leadAssignment.update({ where: { id: a.id }, data: { status: 'ACCEPTED', acceptedAt: now } });
    await tx.lead.update({ where: { id: leadId }, data: { status: 'ACCEPTED' } });
    await tx.leadActivity.create({ data: { leadId, actorId, type: 'STATUS', note: 'Accepted by dealer' } });
    return u;
  });
  await recomputePerformance(dealerId, (now.getTime() - a.assignedAt.getTime()) / 1000);
  const lead = await prisma.lead.findUniqueOrThrow({ where: { id: leadId }, include: { currentDealer: true } });
  await notify(lead.customerId, { template: 'lead.accepted', title: 'A dealer will contact you shortly', body: `${lead.currentDealer?.displayName} has received your enquiry.`, data: { url: '/account/enquiries' }, channels: ['SMS'] });
  return updated;
}

export async function declineLead(leadId: string, dealerId: string, actorId: string, reason: string) {
  const a = await activeAssignmentFor(leadId, dealerId);
  await prisma.$transaction(async (tx) => {
    await tx.leadAssignment.update({ where: { id: a.id }, data: { status: 'DECLINED', endedAt: new Date() } });
    if (a.creditsCharged > 0)
      await creditWallet(tx, dealerId, { currency: 'CREDIT', amount: BigInt(a.creditsCharged), type: 'LEAD_REFUND', referenceType: 'LeadAssignment', referenceId: a.id, description: 'Lead declined', actorId });
    await tx.lead.update({ where: { id: leadId }, data: { status: 'NEW', currentDealerId: null } });
    await tx.leadActivity.create({ data: { leadId, actorId, type: 'STATUS', note: `Declined by dealer: ${reason}` } });
  });
  const lead = await prisma.lead.findUniqueOrThrow({ where: { id: leadId } });
  if (!lead.listingId) await assignLead(leadId, {}).catch(() => undefined);
  else await prisma.lead.update({ where: { id: leadId }, data: { status: 'UNASSIGNED' } });
}

const DEALER_STATUS_FLOW: Partial<Record<LeadStatus, LeadStatus[]>> = {
  ACCEPTED: ['CONTACTED', 'FOLLOW_UP', 'WON', 'LOST'],
  CONTACTED: ['FOLLOW_UP', 'WON', 'LOST'],
  FOLLOW_UP: ['CONTACTED', 'FOLLOW_UP', 'WON', 'LOST'],
};

export async function updateLeadStatus(leadId: string, dealerId: string, actorId: string, to: LeadStatus, note?: string) {
  const a = await activeAssignmentFor(leadId, dealerId);
  if (a.status !== 'ACCEPTED') throw conflict('Accept the lead first');
  const lead = await prisma.lead.findUniqueOrThrow({ where: { id: leadId } });
  if (!(DEALER_STATUS_FLOW[lead.status] ?? []).includes(to)) throw conflict(`Cannot move a ${lead.status} lead to ${to}`);
  await prisma.$transaction(async (tx) => {
    await tx.lead.update({ where: { id: leadId }, data: { status: to } });
    if (to === 'CONTACTED' && !a.contactedAt) await tx.leadAssignment.update({ where: { id: a.id }, data: { contactedAt: new Date() } });
    if (to === 'WON' || to === 'LOST') await tx.leadAssignment.update({ where: { id: a.id }, data: { status: 'COMPLETED', endedAt: new Date() } });
    if (to === 'WON') await tx.dealerPerformance.update({ where: { dealerId }, data: { leadsWon: { increment: 1 } } });
    await tx.leadActivity.create({ data: { leadId, actorId, type: 'STATUS', note: note ? `${to}: ${note}` : to } });
  });
  if (to === 'WON') await recomputePerformance(dealerId);
}

/** Sweeper: expire overdue assignments, refund credits, and reassign. Run every minute by the worker. */
export async function expireOverdueAssignments() {
  const overdue = await prisma.leadAssignment.findMany({ where: { status: 'ACTIVE', respondBy: { lt: new Date() } }, take: 200 });
  for (const a of overdue) {
    const changed = await prisma.$transaction(async (tx) => {
      const res = await tx.leadAssignment.updateMany({ where: { id: a.id, status: 'ACTIVE' }, data: { status: 'EXPIRED', endedAt: new Date() } });
      if (!res.count) return false; // accepted in the meantime
      if (a.creditsCharged > 0)
        await creditWallet(tx, a.dealerId, { currency: 'CREDIT', amount: BigInt(a.creditsCharged), type: 'LEAD_REFUND', referenceType: 'LeadAssignment', referenceId: a.id, description: 'Lead not accepted in time' });
      await tx.lead.update({ where: { id: a.leadId }, data: { status: 'NEW', currentDealerId: null } });
      await tx.leadActivity.create({ data: { leadId: a.leadId, type: 'SYSTEM', note: 'Dealer did not respond in time — reassigning' } });
      await tx.dealerPerformance.update({ where: { dealerId: a.dealerId }, data: { leadsExpired: { increment: 1 } } });
      return true;
    });
    if (!changed) continue;
    await recomputePerformance(a.dealerId);
    const lead = await prisma.lead.findUniqueOrThrow({ where: { id: a.leadId } });
    if (lead.listingId) await prisma.lead.update({ where: { id: lead.id }, data: { status: 'UNASSIGNED' } });
    else await assignLead(a.leadId, {}).catch((err) => logger.warn({ err }, 'reassignment failed'));
  }
  return overdue.length;
}

/** 0–100 score: rewards acceptance, speed and conversions; penalises expiries. */
export async function recomputePerformance(dealerId: string, newResponseSec?: number) {
  const p = await prisma.dealerPerformance.upsert({ where: { dealerId }, update: {}, create: { dealerId } });
  const [accepted] = await Promise.all([prisma.leadAssignment.count({ where: { dealerId, acceptedAt: { not: null } } })]);
  let avg = p.avgResponseSeconds;
  if (newResponseSec !== undefined) avg = accepted <= 1 ? Math.round(newResponseSec) : Math.round((p.avgResponseSeconds * (accepted - 1) + newResponseSec) / accepted);
  const assigned = Math.max(p.leadsAssigned, 1);
  const acceptRate = accepted / assigned;
  const expireRate = p.leadsExpired / assigned;
  const winRate = accepted ? p.leadsWon / accepted : 0;
  const speed = avg ? Math.max(0, 1 - avg / 3600) : 0.5;
  const score = Math.max(0, Math.min(100, 30 + 30 * acceptRate + 20 * winRate + 20 * speed - 30 * expireRate));
  await prisma.dealerPerformance.update({ where: { dealerId }, data: { leadsAccepted: accepted, avgResponseSeconds: avg, score } });
}

export async function resolveDispute(disputeId: string, adminId: string, approve: boolean, resolution: string) {
  const d = await prisma.leadDispute.findUnique({ where: { id: disputeId } });
  if (!d) throw notFound('Dispute');
  if (d.status !== 'OPEN') throw conflict('Dispute already resolved');
  const assignment = await prisma.leadAssignment.findFirst({ where: { leadId: d.leadId, dealerId: d.dealerId }, orderBy: { assignedAt: 'desc' } });
  const refund = approve ? (assignment?.creditsCharged ?? 0) : 0;
  const updated = await prisma.$transaction(async (tx) => {
    if (refund > 0 && assignment) {
      await creditWallet(tx, d.dealerId, { currency: 'CREDIT', amount: BigInt(refund), type: 'LEAD_REFUND', referenceType: 'LeadDispute', referenceId: d.id, description: 'Dispute approved', actorId: adminId });
      await tx.leadAssignment.update({ where: { id: assignment.id }, data: { status: 'REFUNDED', endedAt: assignment.endedAt ?? new Date() } });
    }
    if (approve) await tx.lead.update({ where: { id: d.leadId }, data: { status: 'CLOSED' } });
    return tx.leadDispute.update({ where: { id: d.id }, data: { status: approve ? 'APPROVED' : 'REJECTED', resolution, refundCredits: refund, resolvedById: adminId, resolvedAt: new Date() } });
  });
  await audit({ actorId: adminId, action: approve ? 'dispute.approve' : 'dispute.reject', entityType: 'LeadDispute', entityId: d.id, after: { refund, resolution } });
  await notifyDealer(d.dealerId, 'dispute.resolved', `Lead dispute ${approve ? 'approved' : 'rejected'}`, resolution, { url: '/dealer/leads' });
  return updated;
}

/** Dealer view of a lead: contact details only once accepted. */
export function dealerLeadView<T extends { phone: string; email: string | null }>(lead: T, accepted: boolean) {
  return accepted ? { ...lead, contactVisible: true } : { ...lead, phone: maskPhone(lead.phone), email: lead.email ? '•••@•••' : null, contactVisible: false };
}
