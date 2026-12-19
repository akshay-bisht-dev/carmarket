import { describe, expect, it } from 'vitest';
import { api, cityId, login, otpSignup, prisma, variantId } from './helpers.js';

describe('data integrity', () => {
  it('ledger entries and audit logs are append-only', async () => {
    const e = await prisma.ledgerEntry.findFirstOrThrow();
    await expect(prisma.ledgerEntry.update({ where: { id: e.id }, data: { amount: 999n } })).rejects.toThrow(/append-only/);
    await expect(prisma.ledgerEntry.delete({ where: { id: e.id } })).rejects.toThrow(/append-only/);
    const a = await prisma.auditLog.create({ data: { action: 'test.append_only', entityType: 'Test' } });
    await expect(prisma.auditLog.delete({ where: { id: a.id } })).rejects.toThrow(/append-only/);
  });

  it('wallet balances cannot go negative', async () => {
    const w = await prisma.wallet.findFirstOrThrow();
    await expect(prisma.wallet.update({ where: { id: w.id }, data: { leadCredits: -1 } })).rejects.toThrow();
  });
});

describe('reviews & moderation', () => {
  it('keeps one review per customer per model (rule 7)', async () => {
    const c = await otpSignup('9000000777', 'Reviewer');
    const m = await prisma.model.findFirstOrThrow({ where: { slug: 'city' } });
    const body = { rating: 4, title: 'Smooth sedan', body: 'Very refined engine and a comfortable ride for long highway trips.' };
    await c.put(`/reviews/models/${m.id}`, body);
    await c.put(`/reviews/models/${m.id}`, { ...body, rating: 5 });
    const mine = await prisma.modelReview.findMany({ where: { userId: c.userId, modelId: m.id } });
    expect(mine).toHaveLength(1);
    expect(mine[0]!.rating).toBe(5);
    expect(mine[0]!.status).toBe('PENDING');
    const mod = await login('moderator@carmarket.local');
    await mod.post(`/admin/reviews/${mine[0]!.id}/moderate`, { kind: 'MODEL', status: 'PUBLISHED' });
    const pub = await api().get(`/api/v1/reviews/models/${m.id}`);
    expect(pub.body.items.some((r: { id: string }) => r.id === mine[0]!.id)).toBe(true);
  });
});

describe('pricing (rule 6: verified vs estimate)', () => {
  it('builds an on-road price with each component flagged', async () => {
    const v = await variantId('creta', 'SX IVT');
    const pune = await api().get(`/api/v1/pricing/on-road?variantId=${v}&cityId=${await cityId('pune')}`);
    expect(pune.status).toBe(200);
    expect(pune.body.components[0].kind).toBe('VERIFIED');
    expect(pune.body.components.find((c: { label: string }) => c.label.startsWith('Insurance')).kind).toBe('ESTIMATE');
    expect(pune.body.kind).toBe('ESTIMATE');
    expect(pune.body.components.some((c: { label: string }) => c.label.startsWith('TCS'))).toBe(true);
    const jaipur = await api().get(`/api/v1/pricing/on-road?variantId=${v}&cityId=${await cityId('jaipur')}`);
    expect(jaipur.body.components[0].kind).toBe('ESTIMATE');
    expect(jaipur.body.components[0].note).toBe('National reference price');
  });

  it('calculates EMI and valuation estimates', async () => {
    const emi = await api().get('/api/v1/pricing/emi?price=1000000&downPayment=200000&rate=9&tenureMonths=60');
    expect(Math.round(emi.body.emiPaise / 100)).toBe(16607);
    const val = await api().post('/api/v1/pricing/valuation').send({ variantId: await variantId('swift', 'VXI'), year: 2021, kmDriven: 45000, ownerCount: 1, condition: 'GOOD' });
    expect(val.body.kind).toBe('ESTIMATE');
    expect(val.body.lowPaise).toBeLessThan(val.body.fairPaise);
    expect(val.body.fairPaise).toBeLessThan(729000_00);
  });
});

describe('privacy', () => {
  it('exports data and anonymises the account on an approved erasure request', async () => {
    const c = await otpSignup('9000000888', 'Leaving User');
    const exp = await c.get('/privacy/export');
    expect(exp.body.user.phone).toBe('+919000000888');
    await c.post('/privacy/consents', { purpose: 'MARKETING_EMAIL', granted: true });
    const req = await c.post('/privacy/requests', { type: 'DELETE', details: 'Please delete my account' });
    expect(req.status).toBe(201);
    const support = await login('support@carmarket.local');
    const done = await support.post(`/admin/privacy-requests/${req.body.id}/process`, { action: 'COMPLETE', resolution: 'Erased' });
    expect(done.body.status).toBe('COMPLETED');
    const u = await prisma.user.findUniqueOrThrow({ where: { id: c.userId } });
    expect(u.phone).toBeNull();
    expect(u.status).toBe('DELETED');
    expect((await c.get('/auth/me')).status).toBe(401);
  });
});

describe('admin configuration & reports', () => {
  it('changes the compare limit and records an audit trail', async () => {
    const admin = await login('admin@carmarket.local');
    expect((await admin.put('/admin/settings/compare.maxVehicles', { value: 'four' })).status).toBe(400);
    await admin.put('/admin/settings/compare.maxVehicles', { value: 3 });
    const ids = (await prisma.listing.findMany({ where: { status: 'ACTIVE' }, take: 4 })).map((l) => l.id);
    expect((await api().get(`/api/v1/listings/compare?ids=${ids.join(',')}`)).status).toBe(400);
    await admin.put('/admin/settings/compare.maxVehicles', { value: 4 });
    const log = await admin.get('/admin/audit?action=settings.update');
    expect(log.body.total).toBeGreaterThanOrEqual(2);
  });

  it('produces reports and CSV exports', async () => {
    const admin = await login('admin@carmarket.local');
    const s = await admin.get('/admin/reports/summary');
    expect(s.status).toBe(200);
    expect(s.body.leadsByType.length).toBeGreaterThan(0);
    const csv = await admin.get('/admin/reports/export?type=payments');
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text.split('\n')[0]).toContain('invoice');
    // A period with no rows still has the header line.
    const empty = await admin.get('/admin/reports/export?type=payments&from=2000-01-01&to=2000-01-02');
    expect(empty.text).toBe('id,createdAt,dealer,purpose,status,taxable,tax,total,refunded,invoice');
  });

  it('publishes an OpenAPI document covering every route', async () => {
    const r = await api().get('/api/docs/openapi.json');
    expect(r.body.openapi).toBe('3.1.0');
    expect(Object.keys(r.body.paths).length).toBeGreaterThan(150);
  });
});
