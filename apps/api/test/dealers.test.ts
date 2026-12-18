import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { api, cityId, dealerId, login, otpSignup, PNG, prisma, variantId } from './helpers.js';

const csv = (rows: string[]) =>
  Buffer.from(['stock_ref,type,brand,model,variant,year,km_driven,owners,color,price,branch,registration_number,stock_count,description,photo_urls,submit', ...rows].join('\n'));

describe('dealer onboarding & inventory', () => {
  it('registers a dealership that cannot publish until verified (rule 2)', async () => {
    const u = await otpSignup('9123400001', 'Dealer Owner');
    const reg = await u.post('/dealer/register', {
      legalName: 'Nashik Wheels Pvt Ltd', displayName: 'Nashik Wheels', gstin: '27AAACN1111A1Z5', stateCode: 'MH', phone: '9123400001', brandsSold: ['tata'],
      branch: { name: 'Main', address: 'College Road, Nashik', cityId: await cityId('pune'), pincode: '411001' },
    });
    expect(reg.status).toBe(201);
    expect(reg.body.status).toBe('PENDING');
    const id = reg.body.id;
    const branchId = reg.body.branches[0].id;
    // starts on the free plan with credits
    expect((await u.get('/dealer/wallet', id)).body.leadCredits).toBe(3);

    const car = await u.post('/dealer/inventory', { type: 'NEW', variantId: await variantId('nexon', 'Smart'), year: 2026, price: 800000, branchId, stockCount: 4 }, id);
    expect(car.status).toBe(201);
    await api().post(`/api/v1/dealer/inventory/${car.body.id}/photos`).set('authorization', `Bearer ${u.token}`).set('x-dealer-id', id).attach('photos', PNG, { filename: 'a.png', contentType: 'image/png' });
    const blocked = await u.post(`/dealer/inventory/${car.body.id}/submit`, {}, id);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('DEALER_NOT_VERIFIED');

    const admin = await login('admin@carmarket.local');
    expect((await admin.post(`/admin/dealers/${id}/verify`)).body.status).toBe('VERIFIED');

    // New-car policy TRUSTED_AUTO: a brand-new dealer still goes to review…
    const r1 = await u.post(`/dealer/inventory/${car.body.id}/submit`, {}, id);
    expect(r1.body.status).toBe('PENDING_APPROVAL');
    // …but with policy AUTO, new cars publish immediately (rule 9)…
    await admin.put('/admin/settings/inventory.newApprovalPolicy', { value: 'AUTO' });
    const car2 = await u.post('/dealer/inventory', { type: 'NEW', variantId: await variantId('punch', 'Adventure'), year: 2026, price: 712000, branchId }, id);
    await api().post(`/api/v1/dealer/inventory/${car2.body.id}/photos`).set('authorization', `Bearer ${u.token}`).set('x-dealer-id', id).attach('photos', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect((await u.post(`/dealer/inventory/${car2.body.id}/submit`, {}, id)).body.status).toBe('ACTIVE');
    // …while used cars always need approval (rule 1).
    const used = await u.post('/dealer/inventory', { type: 'USED', variantId: await variantId('punch', 'Adventure'), year: 2022, kmDriven: 20000, price: 550000, branchId }, id);
    await api().post(`/api/v1/dealer/inventory/${used.body.id}/photos`).set('authorization', `Bearer ${u.token}`).set('x-dealer-id', id).attach('photos', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect((await u.post(`/dealer/inventory/${used.body.id}/submit`, {}, id)).body.status).toBe('PENDING_APPROVAL');
    await admin.put('/admin/settings/inventory.newApprovalPolicy', { value: 'TRUSTED_AUTO' });
  });

  it('lets one user manage multiple dealerships and scopes access by membership (rule 3)', async () => {
    const rohan = await login('dealer@carmarket.local');
    const me = await rohan.get('/auth/me');
    expect(me.body.dealerships.map((d: { slug: string }) => d.slug).sort()).toEqual(['mumbai-motors', 'pune-auto-hub']);
    expect((await rohan.get('/dealer/dashboard', await dealerId('mumbai-motors'))).status).toBe(200);
    expect((await rohan.get('/dealer/dashboard', await dealerId('bengaluru-car-point'))).status).toBe(403);
  });

  it('restricts sales staff to their permissions', async () => {
    const priya = await login('sales@carmarket.local');
    const hub = await dealerId('pune-auto-hub');
    expect((await priya.get('/dealer/inventory', hub)).status).toBe(200);
    expect((await priya.get('/dealer/staff', hub)).status).toBe(403);
    expect((await priya.get('/dealer/wallet', hub)).status).toBe(403);
  });

  it('imports inventory from CSV with per-row errors and upserts by stock_ref', async () => {
    const rohan = await login('dealer@carmarket.local');
    const hub = await dealerId('pune-auto-hub');
    const file = csv([
      'IMP-1,USED,Maruti Suzuki,Swift,VXI,2020,41000,1,Red,520000,Baner Showroom,MH12AB1111,1,Nice car,https://example.com/a.jpg,false',
      'IMP-2,NEW,Hyundai,Creta,SX IVT,2026,0,0,White,1745000,Baner Showroom,,3,,,false',
      'IMP-3,USED,Nonexistent,Car,X,2020,1000,1,Red,100000,Baner Showroom,,1,,,false',
      'IMP-4,USED,Tata,Nexon,Smart,1890,1000,1,Red,100000,Baner Showroom,,1,,,false',
    ]);
    const r = await api().post('/api/v1/dealer/inventory/import').set('authorization', `Bearer ${rohan.token}`).set('x-dealer-id', hub).attach('file', file, { filename: 'stock.csv', contentType: 'text/csv' });
    expect(r.status).toBe(202);
    const done = await rohan.get(`/dealer/inventory/imports/${r.body.id}`, hub);
    expect(done.body.status).toBe('COMPLETED');
    expect(done.body.createdRows).toBe(2);
    expect(done.body.errorRows).toBe(2);
    expect(done.body.errors.map((e: { row: number }) => e.row)).toEqual([4, 5]);
    // re-import updates instead of duplicating
    const again = await api().post('/api/v1/dealer/inventory/import').set('authorization', `Bearer ${rohan.token}`).set('x-dealer-id', hub).attach('file', csv(['IMP-1,USED,Maruti Suzuki,Swift,VXI,2020,42000,1,Red,515000,Baner Showroom,MH12AB1111,1,,,false']), { filename: 'stock.csv', contentType: 'text/csv' });
    const d2 = await rohan.get(`/dealer/inventory/imports/${again.body.id}`, hub);
    expect(d2.body.updatedRows).toBe(1);
    expect(await prisma.listing.count({ where: { dealerId: hub, externalRef: 'IMP-1' } })).toBe(1);
  });

  it('imports inventory from an Excel workbook', async () => {
    const rohan = await login('dealer@carmarket.local');
    const hub = await dealerId('pune-auto-hub');
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Inventory');
    ws.addRow(['stock_ref', 'type', 'brand', 'model', 'variant', 'year', 'km_driven', 'owners', 'color', 'price', 'branch', 'registration_number', 'stock_count', 'description', 'photo_urls', 'submit']);
    ws.addRow(['XLS-1', 'USED', 'Hyundai', 'Creta', 'SX IVT', 2022, 18000, 1, 'Grey', 1390000, 'Baner Showroom', 'MH12XL0001', 1, 'From Excel', '', 'false']);
    const file = Buffer.from(await wb.xlsx.writeBuffer());
    const r = await api().post('/api/v1/dealer/inventory/import').set('authorization', `Bearer ${rohan.token}`).set('x-dealer-id', hub)
      .attach('file', file, { filename: 'stock.xlsx', contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    expect(r.status).toBe(202);
    const done = await rohan.get(`/dealer/inventory/imports/${r.body.id}`, hub);
    expect(done.body.status).toBe('COMPLETED');
    expect(done.body.createdRows).toBe(1);
    expect(done.body.errorRows).toBe(0);
    expect(await prisma.listing.count({ where: { dealerId: hub, externalRef: 'XLS-1' } })).toBe(1);
  });

  it('manages branches, staff and availability', async () => {
    const rohan = await login('dealer@carmarket.local');
    const hub = await dealerId('pune-auto-hub');
    const b = await rohan.post('/dealer/branches', { name: 'Hinjewadi', address: 'Phase 2, Hinjewadi', cityId: await cityId('pune'), pincode: '411057' }, hub);
    expect(b.status).toBe(201);
    expect(b.body.lat).toBeCloseTo(18.59, 1);
    const s = await rohan.post('/dealer/staff', { name: 'New Sales', phone: '9123499999', role: 'SALES', branchId: b.body.id, permissions: ['leads.read'] }, hub);
    expect(s.status).toBe(201);
    const l = await prisma.listing.findFirstOrThrow({ where: { dealerId: hub, status: 'ACTIVE', type: 'NEW' } });
    const av = await rohan.post(`/dealer/inventory/${l.id}/availability`, { availability: 'RESERVED', stockCount: 1 }, hub);
    expect(av.body.availability).toBe('RESERVED');
  });
});
