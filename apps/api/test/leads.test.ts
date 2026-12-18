import { describe, expect, it } from 'vitest';
import { cityId, dealerId, login, prisma } from './helpers.js';
import { assignLead, expireOverdueAssignments } from '../src/modules/leadService.js';

const credits = async (slug: string) => (await prisma.wallet.findUniqueOrThrow({ where: { dealerId: await dealerId(slug) } })).leadCredits;

describe('lead management', () => {
  it('auto-assigns model enquiries to an eligible nearby dealer and charges a credit (rule 4)', async () => {
    const c = await login('customer@carmarket.local');
    const before = { hub: await credits('pune-auto-hub'), mm: await credits('mumbai-motors') };
    const creta = await prisma.model.findFirstOrThrow({ where: { slug: 'creta' } });
    const r = await c.post('/leads', { type: 'BEST_OFFER', modelId: creta.id, cityId: await cityId('pune'), message: 'Best price?' });
    expect(r.status).toBe(201);
    const lead = await prisma.lead.findUniqueOrThrow({ where: { id: r.body.id }, include: { assignments: true, currentDealer: true } });
    expect(lead.status).toBe('ASSIGNED');
    expect(lead.assignments).toHaveLength(1);
    expect(['pune-auto-hub', 'mumbai-motors']).toContain(lead.currentDealer!.slug);
    const after = { hub: await credits('pune-auto-hub'), mm: await credits('mumbai-motors') };
    expect(before.hub + before.mm - (after.hub + after.mm)).toBe(1);
    const ledger = await prisma.ledgerEntry.findFirst({ where: { referenceId: lead.assignments[0]!.id, type: 'LEAD_CHARGE' } });
    expect(ledger?.amount).toBe(-1n);
    // duplicate enquiry within 24h is merged
    const dup = await c.post('/leads', { type: 'BEST_OFFER', modelId: creta.id, cityId: await cityId('pune') });
    expect(dup.body.duplicate).toBe(true);
  });

  it('never allows two active assignments for one lead, even concurrently (rule 5)', async () => {
    const customer = await prisma.user.findUniqueOrThrow({ where: { email: 'customer@carmarket.local' } });
    const model = await prisma.model.findFirstOrThrow({ where: { slug: 'swift' } });
    const lead = await prisma.lead.create({ data: { type: 'BEST_OFFER', customerId: customer.id, modelId: model.id, cityId: await cityId('pune'), name: 'X', phone: '+919876543210' } });
    const results = await Promise.allSettled([assignLead(lead.id, {}), assignLead(lead.id, {}), assignLead(lead.id, {})]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.leadAssignment.count({ where: { leadId: lead.id, status: { in: ['ACTIVE', 'ACCEPTED'] } } })).toBe(1);
    // the database itself refuses a second active row
    const d = await prisma.dealer.findFirstOrThrow({ where: { status: 'VERIFIED' } });
    await expect(prisma.leadAssignment.create({ data: { leadId: lead.id, dealerId: d.id, respondBy: new Date() } })).rejects.toThrow();
  });

  it('hides contact details until accepted, then supports the CRM pipeline', async () => {
    const lead = await prisma.lead.findFirstOrThrow({ where: { status: 'ASSIGNED', currentDealer: { slug: { in: ['pune-auto-hub', 'mumbai-motors'] } } }, include: { currentDealer: true } });
    const rohan = await login('dealer@carmarket.local'); // member of both dealerships
    const did = lead.currentDealerId!;
    const before = await rohan.get(`/dealer/leads/${lead.id}`, did);
    expect(before.body.contactVisible).toBe(false);
    expect(before.body.phone).toContain('******');
    await rohan.post(`/dealer/leads/${lead.id}/accept`, {}, did);
    const after = await rohan.get(`/dealer/leads/${lead.id}`, did);
    expect(after.body.phone).toBe(lead.phone);
    await rohan.post(`/dealer/leads/${lead.id}/status`, { status: 'CONTACTED' }, did);
    const fu = await rohan.post(`/dealer/leads/${lead.id}/activities`, { type: 'FOLLOW_UP', note: 'Call back', dueAt: new Date(Date.now() + 3600_000).toISOString() }, did);
    expect(fu.status).toBe(201);
    expect((await rohan.post(`/dealer/leads/${lead.id}/status`, { status: 'WON' }, did)).status).toBe(204);
    const perf = await prisma.dealerPerformance.findUniqueOrThrow({ where: { dealerId: did } });
    expect(perf.leadsWon).toBeGreaterThan(0);
    // closed leads cannot be moved again
    expect((await rohan.post(`/dealer/leads/${lead.id}/status`, { status: 'LOST' }, did)).status).toBe(404);
  });

  it('expires unanswered leads after the deadline, refunds the credit and reassigns', async () => {
    const customer = await prisma.user.findUniqueOrThrow({ where: { email: 'customer@carmarket.local' } });
    const model = await prisma.model.findFirstOrThrow({ where: { slug: 'nexon' } });
    const lead = await prisma.lead.create({ data: { type: 'BEST_OFFER', customerId: customer.id, modelId: model.id, cityId: await cityId('pune'), name: 'Y', phone: '+919876543210' } });
    const first = await assignLead(lead.id, {});
    const creditsBefore = (await prisma.wallet.findUniqueOrThrow({ where: { dealerId: first!.dealerId } })).leadCredits;
    await prisma.leadAssignment.update({ where: { id: first!.id }, data: { respondBy: new Date(Date.now() - 1000) } });
    await expireOverdueAssignments();
    const a1 = await prisma.leadAssignment.findUniqueOrThrow({ where: { id: first!.id } });
    expect(a1.status).toBe('EXPIRED');
    expect((await prisma.wallet.findUniqueOrThrow({ where: { dealerId: first!.dealerId } })).leadCredits).toBe(creditsBefore + 1);
    const all = await prisma.leadAssignment.findMany({ where: { leadId: lead.id }, orderBy: { assignedAt: 'asc' } });
    const after = await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } });
    if (all.length > 1) {
      expect(all[1]!.dealerId).not.toBe(first!.dealerId);
      expect(after.status).toBe('ASSIGNED');
    } else expect(after.status).toBe('UNASSIGNED');
  });

  it('lets admins override the assignment, refunding the previous dealer', async () => {
    const admin = await login('admin@carmarket.local');
    const lead = await prisma.lead.findFirstOrThrow({ where: { status: { in: ['ASSIGNED', 'UNASSIGNED'] }, listingId: null } });
    const target = await dealerId('bengaluru-car-point');
    const r = await admin.post(`/admin/leads/${lead.id}/assign`, { dealerId: target, reason: 'Customer asked for this dealer' });
    expect(r.body.dealerId).toBe(target);
    const active = await prisma.leadAssignment.findMany({ where: { leadId: lead.id, status: { in: ['ACTIVE', 'ACCEPTED'] } } });
    expect(active).toHaveLength(1);
    expect(await prisma.auditLog.count({ where: { entityId: lead.id, action: 'lead.override_assign' } })).toBe(1);
  });

  it('refunds credits when an admin upholds a dealer dispute', async () => {
    const customer = await prisma.user.findUniqueOrThrow({ where: { email: 'customer@carmarket.local' } });
    const model = await prisma.model.findFirstOrThrow({ where: { slug: 'brezza' } });
    const lead = await prisma.lead.create({ data: { type: 'BEST_OFFER', customerId: customer.id, modelId: model.id, cityId: await cityId('pune'), name: 'Z', phone: '+919876543210' } });
    const a = await assignLead(lead.id, {});
    const rohan = await login('dealer@carmarket.local');
    const d = await rohan.post(`/dealer/leads/${lead.id}/dispute`, { reason: 'INVALID_CONTACT', details: 'Number unreachable' }, a!.dealerId);
    expect(d.status).toBe(201);
    const before = (await prisma.wallet.findUniqueOrThrow({ where: { dealerId: a!.dealerId } })).leadCredits;
    const fin = await login('finance@carmarket.local');
    const res = await fin.post(`/admin/disputes/${d.body.id}/resolve`, { approve: true, resolution: 'Verified number is invalid' });
    expect(res.body.status).toBe('APPROVED');
    expect((await prisma.wallet.findUniqueOrThrow({ where: { dealerId: a!.dealerId } })).leadCredits).toBe(before + 1);
  });
});
