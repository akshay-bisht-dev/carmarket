import { z } from 'zod';
import ExcelJS from 'exceljs';
import { parse as parseCsv } from 'csv-parse/sync';
import { DocumentType, type Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { moduleRouter, idParams, pageQuery, paginate, paged } from '../lib/route.js';
import { badRequest, conflict, notFound, unprocessable } from '../lib/errors.js';
import { requireVerifiedDealer } from '../lib/dealerAccess.js';
import { enqueue, registerJob } from '../lib/queue.js';
import { getPrivateObject, putObject } from '../lib/storage.js';
import { getSetting } from '../lib/settings.js';
import { audit } from '../lib/audit.js';
import { slugify } from '../lib/util.js';
import {
  addPhotos,
  changeStatusByOwner,
  createListing,
  docUpload,
  listingInput,
  listingPatch,
  photoUpload,
  storeDocument,
  submitListing,
  updateListing,
  withPrivateFields,
} from './listingService.js';
import { debitWallet } from './wallet.js';

const r = moduleRouter('/dealer/inventory', 'Dealer inventory');
export default r;

async function ownStock(dealerId: string, id: string, branchId: string | null) {
  const l = await prisma.listing.findFirst({ where: { id, dealerId, ...(branchId ? { branchId } : {}) } });
  if (!l) throw notFound('Listing');
  return l;
}

r.get(
  '/',
  {
    summary: 'Inventory list',
    dealer: 'inventory.read',
    query: pageQuery.extend({
      status: z.enum(['DRAFT', 'PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'SOLD', 'INACTIVE', 'EXPIRED']).optional(),
      type: z.enum(['NEW', 'USED']).optional(),
      branchId: z.uuid().optional(),
      q: z.string().max(80).optional(),
    }),
  },
  async ({ dealer, query }) => {
    const where: Prisma.ListingWhereInput = {
      dealerId: dealer.dealerId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(dealer.branchId ? { branchId: dealer.branchId } : query.branchId ? { branchId: query.branchId } : {}),
      ...(query.q ? { OR: [{ title: { contains: query.q, mode: 'insensitive' } }, { externalRef: { contains: query.q, mode: 'insensitive' } }] } : {}),
    };
    const [rows, total] = await Promise.all([
      prisma.listing.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        ...paginate(query),
        include: { photos: { take: 1, orderBy: { sortOrder: 'asc' } }, branch: { select: { name: true } }, _count: { select: { leads: true, favourites: true } } },
      }),
      prisma.listing.count({ where }),
    ]);
    return paged(rows.map(withPrivateFields), total, query);
  },
);

r.get('/template.csv', { summary: 'CSV template for bulk import', dealer: 'inventory.write' }, ({ res }) => {
  res.setHeader('content-type', 'text/csv');
  res.setHeader('content-disposition', 'attachment; filename="inventory-template.csv"');
  res.send(
    [
      'stock_ref,type,brand,model,variant,year,km_driven,owners,color,price,branch,registration_number,stock_count,description,photo_urls,submit',
      'STK-001,USED,Maruti Suzuki,Swift,VXI,2021,32000,1,Red,585000,Main Showroom,MH12AB1234,1,Single owner,https://example.com/a.jpg|https://example.com/b.jpg,true',
      'NEW-CRETA-SX,NEW,Hyundai,Creta,SX Diesel AT,2026,0,0,White,1890000,Main Showroom,,5,,https://example.com/creta.jpg,true',
    ].join('\n'),
  );
});

r.get('/imports', { summary: 'Import history', dealer: 'inventory.write' }, ({ dealer }) =>
  prisma.inventoryImport.findMany({ where: { dealerId: dealer.dealerId }, orderBy: { createdAt: 'desc' }, take: 50 }),
);

r.get('/imports/:id', { summary: 'Import result with per-row errors', dealer: 'inventory.write', params: idParams }, async ({ dealer, params }) => {
  const i = await prisma.inventoryImport.findFirst({ where: { id: params.id, dealerId: dealer.dealerId } });
  if (!i) throw notFound('Import');
  return i;
});

r.post(
  '/import',
  {
    summary: 'Bulk import inventory from CSV or Excel (.xlsx); rows upsert by stock_ref',
    dealer: 'inventory.write',
    status: 202,
    upload: { field: 'file', maxCount: 1, maxSizeMb: 5, accept: /^(text\/csv|application\/vnd\.ms-excel|application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|application\/octet-stream)$/ },
  },
  async ({ dealer, files, me }) => {
    const f = files[0];
    if (!f) throw badRequest('Upload a CSV or XLSX file');
    const isXlsx = f.originalname.toLowerCase().endsWith('.xlsx');
    if (!isXlsx && !f.originalname.toLowerCase().endsWith('.csv')) throw badRequest('Only .csv and .xlsx files are supported');
    const imp = await prisma.inventoryImport.create({ data: { dealerId: dealer.dealerId, uploadedById: me.id, fileName: f.originalname.slice(0, 200) } });
    await putObject(`imports/${dealer.dealerId}/${imp.id}${isXlsx ? '.xlsx' : '.csv'}`, f.buffer, { private: true, contentType: f.mimetype });
    await enqueue('inventory.import', { importId: imp.id, key: `imports/${dealer.dealerId}/${imp.id}${isXlsx ? '.xlsx' : '.csv'}`, xlsx: isXlsx });
    return prisma.inventoryImport.findUniqueOrThrow({ where: { id: imp.id } });
  },
);

async function readRows(buf: Buffer, xlsx: boolean): Promise<Array<Record<string, string>>> {
  if (!xlsx) return parseCsv(buf, { columns: (h: string[]) => h.map((x) => x.trim().toLowerCase()), skip_empty_lines: true, trim: true, bom: true });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const headers: string[] = [];
  ws.getRow(1).eachCell((c, i) => (headers[i] = String(c.text).trim().toLowerCase()));
  const out: Array<Record<string, string>> = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const rec: Record<string, string> = {};
    row.eachCell({ includeEmpty: true }, (c, i) => headers[i] && (rec[headers[i]!] = String(c.text ?? '').trim()));
    if (Object.values(rec).some(Boolean)) out.push(rec);
  });
  return out;
}

registerJob('inventory.import', async ({ importId, key, xlsx }: { importId: string; key: string; xlsx: boolean }) => {
  const imp = await prisma.inventoryImport.update({ where: { id: importId }, data: { status: 'PROCESSING' } });
  const errors: Array<{ row: number; stockRef?: string; error: string }> = [];
  let created = 0, updated = 0;
  try {
    const rows = await readRows(await getPrivateObject(key), xlsx);
    if (rows.length > 2000) throw new Error('A single import can contain at most 2,000 rows');
    const branches = await prisma.dealerBranch.findMany({ where: { dealerId: imp.dealerId, isActive: true } });
    const variants = await prisma.variant.findMany({ where: { isActive: true }, include: { generation: { include: { model: { include: { brand: true } } } } } });
    const findVariant = (b: string, m: string, v: string) =>
      variants.find((x) => slugify(x.generation.model.brand.name) === slugify(b) && slugify(x.generation.model.name) === slugify(m) && slugify(x.name) === slugify(v));

    for (const [i, row] of rows.entries()) {
      const rowNo = i + 2;
      const ref = row.stock_ref || undefined;
      try {
        const variant = findVariant(row.brand ?? '', row.model ?? '', row.variant ?? '');
        if (!variant) throw new Error(`Unknown vehicle "${row.brand} ${row.model} ${row.variant}"`);
        const branch = branches.find((b) => slugify(b.name) === slugify(row.branch ?? '')) ?? (branches.length === 1 ? branches[0] : undefined);
        if (!branch) throw new Error(`Unknown branch "${row.branch}"`);
        const input = listingInput.parse({
          variantId: variant.id,
          type: (row.type ?? 'USED').toUpperCase(),
          year: Number(row.year),
          kmDriven: Number(row.km_driven || 0),
          ownerCount: Number(row.owners || (row.type?.toUpperCase() === 'NEW' ? 0 : 1)),
          color: row.color || null,
          price: Number(String(row.price).replace(/[,₹\s]/g, '')),
          branchId: branch.id,
          registrationNumber: row.registration_number || null,
          stockCount: Number(row.stock_count || 1),
          description: row.description || null,
          externalRef: ref ?? null,
        });
        const existing = ref ? await prisma.listing.findFirst({ where: { dealerId: imp.dealerId, externalRef: ref } }) : null;
        const listing = existing ? await updateListing(existing, input, imp.uploadedById) : await createListing({ kind: 'DEALER', dealerId: imp.dealerId, userId: imp.uploadedById }, input);
        existing ? updated++ : created++;
        const urls = (row.photo_urls ?? '').split('|').map((u) => u.trim()).filter((u) => /^https:\/\//.test(u));
        if (urls.length && !(await prisma.listingPhoto.count({ where: { listingId: listing.id } }))) {
          await prisma.listingPhoto.createMany({ data: urls.slice(0, 20).map((url, n) => ({ listingId: listing.id, url, sortOrder: n })) });
        }
        if (String(row.submit).toLowerCase() === 'true' && ['DRAFT', 'REJECTED'].includes(listing.status)) await submitListing(listing, imp.uploadedById);
      } catch (err) {
        const msg = err instanceof z.ZodError ? err.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') : (err as Error).message;
        errors.push({ row: rowNo, stockRef: ref, error: msg.slice(0, 300) });
      }
    }
    await prisma.inventoryImport.update({
      where: { id: importId },
      data: { status: 'COMPLETED', totalRows: rows.length, createdRows: created, updatedRows: updated, errorRows: errors.length, errors, completedAt: new Date() },
    });
  } catch (err) {
    await prisma.inventoryImport.update({ where: { id: importId }, data: { status: 'FAILED', errors: [{ row: 0, error: (err as Error).message }], completedAt: new Date() } });
  }
});

r.get('/:id', { summary: 'Inventory item detail', dealer: 'inventory.read', params: idParams }, async ({ dealer, params }) => {
  await ownStock(dealer.dealerId, params.id, dealer.branchId);
  const l = await prisma.listing.findUniqueOrThrow({
    where: { id: params.id },
    include: {
      photos: { orderBy: { sortOrder: 'asc' } },
      documents: { select: { id: true, type: true, status: true, originalName: true } },
      statusHistory: { orderBy: { createdAt: 'desc' } },
      priceHistory: { orderBy: { createdAt: 'desc' } },
      variant: { include: { generation: { include: { model: { include: { brand: true } } } } } },
    },
  });
  return withPrivateFields(l);
});

r.post('/', { summary: 'Add a vehicle to inventory (draft)', dealer: 'inventory.write', body: listingInput, status: 201 }, async ({ dealer, body, me }) => {
  if (dealer.branchId && body.branchId !== dealer.branchId) throw badRequest('You can only add stock to your own branch');
  return withPrivateFields(await createListing({ kind: 'DEALER', dealerId: dealer.dealerId, userId: me.id }, body));
});

r.patch('/:id', { summary: 'Edit an inventory item', dealer: 'inventory.write', params: idParams, body: listingPatch.omit({ type: true }) }, async ({ dealer, params, body, me }) =>
  withPrivateFields(await updateListing(await ownStock(dealer.dealerId, params.id, dealer.branchId), body, me.id)),
);

r.post('/:id/photos', { summary: 'Upload photos', dealer: 'inventory.write', params: idParams, upload: photoUpload, status: 201 }, async ({ dealer, params, files }) =>
  addPhotos(await ownStock(dealer.dealerId, params.id, dealer.branchId), files),
);

r.delete('/:id/photos/:photoId', { summary: 'Delete a photo', dealer: 'inventory.write', params: z.object({ id: z.uuid(), photoId: z.uuid() }) }, async ({ dealer, params }) => {
  await ownStock(dealer.dealerId, params.id, dealer.branchId);
  await prisma.listingPhoto.deleteMany({ where: { id: params.photoId, listingId: params.id } });
});

r.post(
  '/:id/documents',
  { summary: 'Attach a vehicle document (private)', dealer: 'inventory.write', params: idParams, upload: docUpload, query: z.object({ type: z.enum(DocumentType) }), status: 201 },
  async ({ dealer, params, files, query, me }) => {
    await ownStock(dealer.dealerId, params.id, dealer.branchId);
    return storeDocument(me.id, files[0], query.type, { listingId: params.id });
  },
);

r.post('/:id/submit', { summary: 'Publish (subject to approval policy)', dealer: 'inventory.write', params: idParams }, async ({ dealer, params, me }) => {
  requireVerifiedDealer(dealer);
  return submitListing(await ownStock(dealer.dealerId, params.id, dealer.branchId), me.id);
});

r.post(
  '/:id/status',
  { summary: 'Mark sold / take offline', dealer: 'inventory.write', params: idParams, body: z.object({ status: z.enum(['SOLD', 'INACTIVE', 'DRAFT']) }) },
  async ({ dealer, params, body, me }) => changeStatusByOwner(await ownStock(dealer.dealerId, params.id, dealer.branchId), body.status, me.id),
);

r.post(
  '/:id/availability',
  { summary: 'Update availability and stock count', dealer: 'inventory.write', params: idParams, body: z.object({ availability: z.enum(['IN_STOCK', 'RESERVED', 'SOLD', 'ON_ORDER']), stockCount: z.number().int().min(0).optional() }) },
  async ({ dealer, params, body, me }) => {
    const l = await ownStock(dealer.dealerId, params.id, dealer.branchId);
    const updated = await prisma.listing.update({
      where: { id: l.id },
      data: { availability: body.availability, ...(body.stockCount !== undefined ? { stockCount: body.stockCount } : {}), ...(body.availability === 'SOLD' && l.status === 'ACTIVE' ? { status: 'SOLD' } : {}) },
    });
    await audit({ actorId: me.id, action: 'listing.availability', entityType: 'Listing', entityId: l.id, before: { availability: l.availability, stockCount: l.stockCount }, after: body });
    await enqueue('search.index', { listingId: l.id });
    return updated;
  },
);

r.post(
  '/:id/feature',
  { summary: 'Feature a listing (paid from wallet balance)', dealer: 'billing.manage', params: idParams, body: z.object({ days: z.number().int().min(1).max(90) }) },
  async ({ dealer, params, body, me }) => {
    const l = await ownStock(dealer.dealerId, params.id, dealer.branchId);
    if (l.status !== 'ACTIVE') throw conflict('Only live listings can be featured');
    const perDay = await getSetting('featured.pricePerDayPaise');
    const cost = BigInt(perDay) * BigInt(body.days);
    const sub = await prisma.subscription.findFirst({ where: { dealerId: dealer.dealerId, status: 'ACTIVE' }, include: { plan: true } });
    const live = await prisma.listing.count({ where: { dealerId: dealer.dealerId, featuredUntil: { gt: new Date() } } });
    if (live >= Math.max(sub?.plan.featuredSlots ?? 0, 1) && !(l.featuredUntil && l.featuredUntil > new Date())) throw unprocessable('All featured slots on your plan are in use', 'PLAN_LIMIT');
    const start = l.featuredUntil && l.featuredUntil > new Date() ? l.featuredUntil : new Date();
    const until = new Date(start.getTime() + body.days * 86400_000);
    return prisma.$transaction(async (tx) => {
      await debitWallet(tx, dealer.dealerId, { currency: 'INR', amount: cost, type: 'FEATURED_CHARGE', referenceType: 'Listing', referenceId: l.id, description: `Featured for ${body.days} days`, actorId: me.id });
      return tx.listing.update({ where: { id: l.id }, data: { featuredUntil: until } });
    });
  },
);
