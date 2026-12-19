import { afterAll, describe, expect, it } from 'vitest';
import { blindIndex, decrypt } from '../src/lib/crypto.js';
import { api, cityId, dealerId, login, otpSignup, PDF, PNG, prisma, variantId, type Client } from './helpers.js';

/** Creates, illustrates and submits a used-car listing as an individual seller. */
async function sellCar(seller: Client, body: Record<string, unknown>) {
  const create = await seller.post('/me/listings', {
    variantId: await variantId('baleno', 'Delta'), year: 2021, kmDriven: 30000, ownerCount: 1, price: 600000, cityId: await cityId('pune'), ...body,
  });
  expect(create.status, JSON.stringify(create.body)).toBe(201);
  const id = create.body.id as string;
  await api().post(`/api/v1/me/listings/${id}/photos`).set('authorization', `Bearer ${seller.token}`).attach('photos', PNG, { filename: 'car.png', contentType: 'image/png' });
  await api().post(`/api/v1/me/listings/${id}/documents?type=RC`).set('authorization', `Bearer ${seller.token}`).attach('file', PDF, { filename: 'rc.pdf', contentType: 'application/pdf' });
  const submitted = await seller.post(`/me/listings/${id}/submit`);
  expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
  return { id, slug: create.body.slug as string, status: submitted.body.status as string };
}

const flagsOf = (listingId: string) => prisma.riskFlag.findMany({ where: { listingId }, orderBy: { score: 'desc' } });

describe('fraud monitoring', () => {
  let copiedListingId = '';
  afterAll(async () => {
    const admin = await login('admin@carmarket.local');
    for (const [k, v] of [['inventory.newApprovalPolicy', 'TRUSTED_AUTO'], ['fraud.maxEnquiriesPerHour', 10]] as const) await admin.put(`/admin/settings/${k}`, { value: v });
  });

  it('stores a normalised, keyed hash of registration numbers and never returns it', async () => {
    expect(blindIndex('registration', 'mh 12-ab 1234')).toBe(blindIndex('registration', 'MH12AB1234'));
    expect(blindIndex('registration', 'MH12AB1234')).not.toBe(blindIndex('vin', 'MH12AB1234')); // separate namespaces
    expect(blindIndex('registration', '')).toBeNull();

    const seller = await login('seller@carmarket.local');
    const { id, slug } = await sellCar(seller, { registrationNumber: 'MH14 ZZ 9001' });
    const row = await prisma.listing.findUniqueOrThrow({ where: { id }, select: { registrationHash: true } });
    expect(row.registrationHash).toBe(blindIndex('registration', 'MH14ZZ9001'));

    const own = await seller.get(`/me/listings/${id}`);
    expect(own.body).not.toHaveProperty('registrationHash');
    expect(own.body).not.toHaveProperty('vinHash');
    const admin = await login('admin@carmarket.local');
    const review = await admin.get(`/admin/listings/${id}`);
    expect(review.body).not.toHaveProperty('registrationHash');
    await admin.post(`/admin/listings/${id}/approve`);
    const pub = await api().get(`/api/v1/listings/${slug}`);
    expect(pub.status).toBe(200);
    expect(JSON.stringify(pub.body)).not.toContain(row.registrationHash!);
  });

  it('flags the same registration listed by a different seller, on a brand-new account', async () => {
    // A dealer's live used car…
    const original = await prisma.listing.findFirstOrThrow({ where: { status: 'ACTIVE', type: 'USED', sellerType: 'DEALER', registrationNumber: { not: null } } });
    const reg = decrypt(original.registrationNumber!);
    // …copied by someone who signed up minutes ago.
    const scammer = await otpSignup('9000000901', 'Copy Paste');
    const { id, status } = await sellCar(scammer, { registrationNumber: reg.toLowerCase() });
    expect(status).toBe('PENDING_APPROVAL');
    copiedListingId = id;

    const flags = await flagsOf(id);
    expect(flags.map((f) => f.signal).sort()).toEqual(['DUPLICATE_REGISTRATION', 'NEW_ACCOUNT']);
    expect(flags[0]).toMatchObject({ signal: 'DUPLICATE_REGISTRATION', score: 60, status: 'OPEN', userId: scammer.userId });
    expect((flags[0]!.details as { otherSeller: boolean }).otherSeller).toBe(true);
    expect((await prisma.listing.findUniqueOrThrow({ where: { id } })).riskScore).toBe(75);

    const admin = await login('admin@carmarket.local');
    const detail = await admin.get(`/admin/listings/${id}`);
    expect(detail.body.possibleDuplicates.map((d: { id: string }) => d.id)).toContain(original.id);
    expect(detail.body.riskFlags).toHaveLength(2);
    expect(detail.body.riskHoldScore).toBe(60);
    const queue = await admin.get('/admin/listings?status=PENDING_APPROVAL&sort=risk');
    expect(queue.body.items[0].id).toBe(id);
  });

  it('flags used cars priced far below their estimated value', async () => {
    const seller = await login('seller@carmarket.local');
    const { id } = await sellCar(seller, { variantId: await variantId('creta', 'SX IVT'), year: 2023, kmDriven: 15000, price: 150000, registrationNumber: 'MH14ZZ9002' });
    const price = (await flagsOf(id)).find((f) => f.signal === 'PRICE_ANOMALY');
    expect(price).toBeTruthy();
    expect(price!.score).toBe(50); // under half of the anomaly threshold
    const d = price!.details as { ratio: number; estimatePaise: number };
    expect(d.ratio).toBeLessThan(0.3);
    expect(d.estimatePaise).toBeGreaterThan(1_000_000_00);

    const fair = await sellCar(seller, { variantId: await variantId('creta', 'SX IVT'), year: 2023, kmDriven: 15000, price: 1500000, registrationNumber: 'MH14ZZ9003' });
    expect((await flagsOf(fair.id)).some((f) => f.signal === 'PRICE_ANOMALY')).toBe(false);
  });

  it('holds risky dealer inventory even when the policy would auto-approve it', async () => {
    const admin = await login('admin@carmarket.local');
    await admin.put('/admin/settings/inventory.newApprovalPolicy', { value: 'AUTO' });
    const rohan = await login('dealer@carmarket.local');
    const vikram = await login('dealer2@carmarket.local');
    const hub = await dealerId('pune-auto-hub');
    const mumbai = await dealerId('mumbai-motors');
    const branch = async (d: string) => (await prisma.dealerBranch.findFirstOrThrow({ where: { dealerId: d } })).id;
    const addNew = async (who: Client, dealer: string, vin: string) => {
      const car = await who.post('/dealer/inventory', { type: 'NEW', variantId: await variantId('nexon', 'Smart'), year: 2026, price: 800000, branchId: await branch(dealer), vin }, dealer);
      expect(car.status, JSON.stringify(car.body)).toBe(201);
      await api().post(`/api/v1/dealer/inventory/${car.body.id}/photos`).set('authorization', `Bearer ${who.token}`).set('x-dealer-id', dealer).attach('photos', PNG, { filename: 'a.png', contentType: 'image/png' });
      return (await who.post(`/dealer/inventory/${car.body.id}/submit`, {}, dealer)).body;
    };
    expect((await addNew(rohan, hub, 'MA3FRAUDVIN000001')).status).toBe('ACTIVE');
    const copy = await addNew(vikram, mumbai, 'ma3-fraudvin-000001');
    expect(copy.status).toBe('PENDING_APPROVAL');
    const history = await prisma.listingStatusHistory.findFirstOrThrow({ where: { listingId: copy.id }, orderBy: { createdAt: 'desc' } });
    expect(history.note).toMatch(/held for review \(risk score 60\)/);
  });

  it('lets staff clear or confirm flags, and does not re-raise a cleared signal', async () => {
    const mod = await login('moderator@carmarket.local');
    const queue = await mod.get(`/admin/risk/flags?status=OPEN&signal=NEW_ACCOUNT&listingId=${copiedListingId}`);
    expect(queue.status).toBe(200);
    expect(queue.body.items).toHaveLength(1);
    const flag = queue.body.items[0];
    expect(flag.listing.riskScore).toBe(75);

    const cleared = await mod.post(`/admin/risk/flags/${flag.id}/review`, { status: 'CLEARED', note: 'Called the seller, genuine new user' });
    expect(cleared.body).toMatchObject({ status: 'CLEARED', reviewNote: 'Called the seller, genuine new user' });
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: flag.listingId } })).riskScore).toBe(60);
    expect((await mod.post(`/admin/risk/flags/${flag.id}/review`, { status: 'CONFIRMED', note: 'again' })).status).toBe(409);

    // Re-submitting re-assesses, but the cleared signal stays cleared.
    const admin = await login('admin@carmarket.local');
    await admin.post(`/admin/listings/${flag.listingId}/reject`, { reason: 'Please re-check the registration' });
    const owner = await prisma.listing.findUniqueOrThrow({ where: { id: flag.listingId } });
    const seller = await otpSignup('9000000901', 'Copy Paste'); // same phone signs the same user back in
    expect(seller.userId).toBe(owner.sellerUserId);
    await seller.post(`/me/listings/${owner.id}/submit`);
    expect((await flagsOf(owner.id)).filter((f) => f.status === 'OPEN').map((f) => f.signal)).toEqual(['DUPLICATE_REGISTRATION']);

    const dup = (await flagsOf(owner.id)).find((f) => f.status === 'OPEN')!;
    expect((await mod.post(`/admin/risk/flags/${dup.id}/review`, { status: 'CONFIRMED', note: 'Copied a dealer listing' })).body.status).toBe('CONFIRMED');
    expect((await prisma.listing.findUniqueOrThrow({ where: { id: owner.id } })).riskScore).toBe(0);
    const audit = await prisma.auditLog.findFirst({ where: { action: 'risk.confirmed', entityId: dup.id } });
    expect(audit?.actorId).toBe(mod.userId);

    const summary = await mod.get('/admin/risk/summary');
    expect(summary.body.open).toBeGreaterThan(0);
  });

  it('flags enquiry bursts without blocking the enquiries', async () => {
    const admin = await login('admin@carmarket.local');
    await admin.put('/admin/settings/fraud.maxEnquiriesPerHour', { value: 2 });
    const c = await otpSignup('9000000902', 'Eager Buyer');
    const listings = await prisma.listing.findMany({ where: { status: 'ACTIVE' }, take: 3, select: { id: true } });
    for (const l of listings) expect((await c.post('/leads', { type: 'ENQUIRY', listingId: l.id, message: 'Still available?' })).status).toBe(201);
    const flag = await prisma.riskFlag.findFirstOrThrow({ where: { userId: c.userId, signal: 'ENQUIRY_VELOCITY' } });
    expect(flag).toMatchObject({ status: 'OPEN', listingId: null, score: 30 });
    expect((flag.details as { count: number }).count).toBe(3);
  });

  it('keeps the review queue for staff only', async () => {
    const customer = await login('customer@carmarket.local');
    expect((await customer.get('/admin/risk/flags')).status).toBe(403);
  });
});
