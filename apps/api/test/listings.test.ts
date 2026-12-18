import { describe, expect, it } from 'vitest';
import { api, cityId, login, PDF, PNG, prisma, variantId } from './helpers.js';

describe('used-car selling by individuals', () => {
  it('requires photos, an RC document and admin approval before publication (rule 1)', async () => {
    const seller = await login('seller@carmarket.local');
    const create = await seller.post('/me/listings', {
      variantId: await variantId('baleno', 'Delta'), year: 2021, kmDriven: 30500, ownerCount: 1, price: 610000, cityId: await cityId('pune'),
      registrationNumber: 'mh 12 xy 4321', description: 'Test car',
    });
    expect(create.status).toBe(201);
    const id = create.body.id;
    expect(create.body.status).toBe('DRAFT');
    expect(create.body.registrationNumber).toBe('MH12XY4321');
    // encrypted at rest
    const raw = await prisma.listing.findUniqueOrThrow({ where: { id } });
    expect(raw.registrationNumber).not.toContain('MH12XY4321');

    const noPhoto = await seller.post(`/me/listings/${id}/submit`);
    expect(noPhoto.body.error.code).toBe('PHOTOS_REQUIRED');

    const bogus = await api().post(`/api/v1/me/listings/${id}/photos`).set('authorization', `Bearer ${seller.token}`).attach('photos', Buffer.from('MZ not an image'), { filename: 'x.png', contentType: 'image/png' });
    expect(bogus.status).toBe(400);
    const up = await api().post(`/api/v1/me/listings/${id}/photos`).set('authorization', `Bearer ${seller.token}`).attach('photos', PNG, { filename: 'car.png', contentType: 'image/png' });
    expect(up.status).toBe(201);

    const noRc = await seller.post(`/me/listings/${id}/submit`);
    expect(noRc.body.error.code).toBe('OWNERSHIP_DOCUMENT_REQUIRED');
    const doc = await api().post(`/api/v1/me/listings/${id}/documents?type=RC`).set('authorization', `Bearer ${seller.token}`).attach('file', PDF, { filename: 'rc.pdf', contentType: 'application/pdf' });
    expect(doc.status).toBe(201);
    const stored = await prisma.document.findUniqueOrThrow({ where: { id: doc.body.id } });
    expect(stored.storageKey).not.toMatch(/^http/); // private key, not a public URL

    const submitted = await seller.post(`/me/listings/${id}/submit`);
    expect(submitted.body.status).toBe('PENDING_APPROVAL');

    // not publicly visible yet
    expect((await api().get(`/api/v1/listings/${create.body.slug}`)).status).toBe(404);

    const mod = await login('moderator@carmarket.local');
    const docUrl = await mod.get(`/admin/documents/${doc.body.id}/url`);
    expect(docUrl.body.url).toMatch(/sig=/);
    const approved = await mod.post(`/admin/listings/${id}/approve`);
    expect(approved.body.status).toBe('ACTIVE');

    const pub = await api().get(`/api/v1/listings/${create.body.slug}`);
    expect(pub.status).toBe(200);
    expect(pub.body.registrationNumber).toBeUndefined();
    expect(pub.body.vin).toBeUndefined();
    expect(pub.body.registrationMasked).toBe('MH12XXXX');
    expect(pub.body.seller.name).toBe('Karan');

    const history = await prisma.listingStatusHistory.findMany({ where: { listingId: id }, orderBy: { createdAt: 'asc' } });
    expect(history.map((h) => h.toStatus)).toEqual(['DRAFT', 'PENDING_APPROVAL', 'ACTIVE']);
    expect(await prisma.auditLog.count({ where: { entityId: id, action: 'listing.approve' } })).toBe(1);
  });

  it('sends significant edits on live used listings back to review and tracks price history', async () => {
    const seller = await login('seller@carmarket.local');
    const l = await prisma.listing.findFirstOrThrow({ where: { sellerUserId: seller.userId, status: 'ACTIVE' } });
    const priceOnly = await seller.patch(`/me/listings/${l.id}`, { price: 400000 });
    expect(priceOnly.body.status).toBe('ACTIVE');
    const km = await seller.patch(`/me/listings/${l.id}`, { kmDriven: 99999 });
    expect(km.body.status).toBe('PENDING_APPROVAL');
    const prices = await prisma.listingPriceHistory.findMany({ where: { listingId: l.id } });
    expect(prices.some((p) => p.pricePaise === 40000000n)).toBe(true);
  });

  it('rejects with a reason and notifies the seller', async () => {
    const mod = await login('moderator@carmarket.local');
    const pending = await prisma.listing.findFirstOrThrow({ where: { status: 'PENDING_APPROVAL', sellerType: 'INDIVIDUAL' } });
    const r = await mod.post(`/admin/listings/${pending.id}/reject`, { reason: 'Photos are blurry' });
    expect(r.body.status).toBe('REJECTED');
    expect(await prisma.notification.count({ where: { userId: pending.sellerUserId!, template: 'listing.rejected' } })).toBeGreaterThan(0);
  });

  it('only shows sellers’ phone numbers to verified users and records a lead', async () => {
    const l = await prisma.listing.findFirstOrThrow({ where: { status: 'ACTIVE', sellerType: 'INDIVIDUAL' } });
    expect((await api().post(`/api/v1/listings/${l.id}/contact`).send({ channel: 'PHONE' })).status).toBe(401);
    const c = await login('customer@carmarket.local');
    const before = await prisma.lead.count({ where: { listingId: l.id } });
    const r = await c.post(`/listings/${l.id}/contact`, { channel: 'WHATSAPP' });
    expect(r.body.whatsappUrl).toMatch(/^https:\/\/wa\.me\/91/);
    expect(await prisma.lead.count({ where: { listingId: l.id } })).toBe(before + 1);
    await c.post(`/listings/${l.id}/contact`, { channel: 'PHONE' }); // de-duplicated within 24h
    expect(await prisma.lead.count({ where: { listingId: l.id } })).toBe(before + 1);
  });
});

describe('search & discovery', () => {
  it('filters, facets and paginates', async () => {
    const r = await api().get('/api/v1/listings?type=USED&fuel=DIESEL,PETROL&sort=price_asc&pageSize=5');
    expect(r.status).toBe(200);
    expect(r.body.items.length).toBeLessThanOrEqual(5);
    const prices = r.body.items.map((i: { pricePaise: number }) => i.pricePaise);
    expect([...prices].sort((a, b) => a - b)).toEqual(prices);
    expect(r.body.facets.fuel.length).toBeGreaterThan(0);
  });

  it('finds cars near a PIN code within a radius, sorted by distance', async () => {
    const r = await api().get('/api/v1/listings?pincode=411045&radiusKm=30&sort=distance');
    expect(r.body.total).toBeGreaterThan(0);
    const d = r.body.items.map((i: { distanceKm: number }) => i.distanceKm);
    expect(d.every((x: number) => x <= 30)).toBe(true);
    expect([...d].sort((a, b) => a - b)).toEqual(d);
  });

  it('understands natural-language queries in English and Hindi', async () => {
    const en = await api().get('/api/v1/listings?q=' + encodeURIComponent('first owner petrol hatchback under 8 lakh'));
    expect(en.body.interpretation.understood).toEqual(expect.arrayContaining(['first owner', 'petrol', 'hatchback']));
    expect(en.body.appliedFilters.maxPrice).toBe(800000);
    const hi = await api().get('/api/v1/listings?q=' + encodeURIComponent('पुणे में 10 लाख से कम डीजल एसयूवी'));
    expect(hi.body.appliedFilters.fuel).toEqual(['DIESEL']);
    expect(hi.body.appliedFilters.bodyType).toEqual(['SUV']);
    expect(hi.body.appliedFilters.city).toBe('pune');
    expect(hi.body.appliedFilters.maxPrice).toBe(1000000);
  });

  it('hides listings of suspended dealers', async () => {
    const admin = await login('admin@carmarket.local');
    const d = await prisma.dealer.findUniqueOrThrow({ where: { slug: 'bengaluru-car-point' } });
    const before = (await api().get('/api/v1/listings?dealer=bengaluru-car-point')).body.total;
    expect(before).toBeGreaterThan(0);
    await admin.post(`/admin/dealers/${d.id}/suspend`, { reason: 'Compliance review' });
    expect((await api().get('/api/v1/listings?dealer=bengaluru-car-point')).body.total).toBe(0);
    await admin.post(`/admin/dealers/${d.id}/reinstate`);
  });

  it('limits comparison to the configured maximum (default 4)', async () => {
    const ids = (await prisma.listing.findMany({ where: { status: 'ACTIVE' }, take: 5 })).map((l) => l.id);
    expect((await api().get(`/api/v1/listings/compare?ids=${ids.slice(0, 4).join(',')}`)).status).toBe(200);
    const five = await api().get(`/api/v1/listings/compare?ids=${ids.join(',')}`);
    expect(five.status).toBe(400);
    const vids = (await prisma.variant.findMany({ take: 3 })).map((v) => v.id);
    const vc = await api().get(`/api/v1/catalog/compare?variantIds=${vids.join(',')}`);
    expect(vc.body.vehicles).toHaveLength(3);
    expect(vc.body.rows.find((r: { label: string }) => r.label === 'Fuel')).toBeTruthy();
  });

  it('saves favourites and searches', async () => {
    const c = await login('customer@carmarket.local');
    const l = await prisma.listing.findFirstOrThrow({ where: { status: 'ACTIVE' }, orderBy: { createdAt: 'desc' } });
    await c.put(`/me/favourites/${l.id}`);
    await c.put(`/me/favourites/${l.id}`); // idempotent
    expect((await c.get('/me/favourites')).body.some((f: { id: string }) => f.id === l.id)).toBe(true);
    const s = await c.post('/me/saved-searches', { name: 'CNG in Pune', query: { fuel: ['CNG'], city: 'pune' } });
    expect(s.status).toBe(201);
  });
});
