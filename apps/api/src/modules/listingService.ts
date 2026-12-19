import { createHash } from 'node:crypto';
import { z } from 'zod';
import { Availability, DocumentType, ListingStatus, Prisma, type Listing } from '@prisma/client';
import type { StoredListing } from '../lib/prisma.js';
import { prisma, type Db } from '../lib/prisma.js';
import { badRequest, conflict, forbidden, notFound, unprocessable } from '../lib/errors.js';
import { decrypt, blindIndex, encrypt } from '../lib/crypto.js';
import { assessListing } from './fraud.js';
import { putObject, signedPrivateUrl } from '../lib/storage.js';
import { getSetting } from '../lib/settings.js';
import { audit } from '../lib/audit.js';
import { enqueue } from '../lib/queue.js';
import { rupeesToPaise, uniqueSlug } from '../lib/util.js';
import { zRupees } from '../lib/route.js';
import { notify } from './notifications.js';

const currentYear = new Date().getFullYear();

const listingBase = z.object({
  variantId: z.uuid(),
  year: z.number().int().min(1980).max(currentYear + 1),
  kmDriven: z.number().int().min(0).max(2_000_000),
  ownerCount: z.number().int().min(0).max(10),
  color: z.string().max(40).optional().nullable(),
  registrationState: z.string().length(2).optional().nullable(),
  registrationNumber: z
    .string()
    .transform((s) => s.toUpperCase().replace(/[\s-]/g, ''))
    .pipe(z.string().regex(/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$|^\d{2}BH\d{4}[A-Z]{1,2}$/, 'Invalid registration number'))
    .optional()
    .nullable(),
  vin: z.string().max(20).optional().nullable(),
  insuranceValidTill: z.coerce.date().optional().nullable(),
  price: zRupees,
  negotiable: z.boolean(),
  description: z.string().max(5000).optional().nullable(),
  cityId: z.uuid().optional(),
  pincode: z.string().regex(/^\d{6}$/).optional().nullable(),
  // dealer-only
  type: z.enum(['NEW', 'USED']),
  branchId: z.uuid().optional(),
  stockCount: z.number().int().min(0).max(10_000),
  externalRef: z.string().max(64).optional().nullable(),
});

/** Create schema: defaults applied. */
export const listingInput = listingBase.extend({
  kmDriven: listingBase.shape.kmDriven.default(0),
  ownerCount: listingBase.shape.ownerCount.default(1),
  negotiable: listingBase.shape.negotiable.default(true),
  type: listingBase.shape.type.default('USED'),
  stockCount: listingBase.shape.stockCount.default(1),
});
/** Update schema: no defaults, so omitted fields are left untouched. */
export const listingPatch = listingBase.partial();
export type ListingInput = z.infer<typeof listingInput>;

const LIVE_OR_REVIEW: Listing['status'][] = ['ACTIVE', 'PENDING_APPROVAL'];
const EDITABLE_WHEN_LIVE_TRIGGERS_REVIEW: Array<keyof ListingInput> = ['variantId', 'year', 'kmDriven', 'ownerCount', 'registrationNumber', 'description'];

async function resolveVariant(variantId: string) {
  const v = await prisma.variant.findUnique({ where: { id: variantId }, include: { generation: { include: { model: { include: { brand: true } } } } } });
  if (!v || !v.isActive) throw badRequest('Unknown or inactive variant');
  return v;
}

async function resolveLocation(input: { cityId?: string; pincode?: string | null; branchId?: string }, dealerId?: string) {
  if (input.branchId) {
    const b = await prisma.dealerBranch.findFirst({ where: { id: input.branchId, dealerId, isActive: true } });
    if (!b) throw badRequest('Unknown branch');
    return { cityId: b.cityId, pincode: b.pincode, lat: b.lat, lng: b.lng, branchId: b.id };
  }
  if (input.pincode) {
    const p = await prisma.pincode.findUnique({ where: { code: input.pincode } });
    if (p) return { cityId: p.cityId, pincode: p.code, lat: p.lat, lng: p.lng };
  }
  if (!input.cityId) throw badRequest('City or PIN code is required');
  const c = await prisma.city.findUnique({ where: { id: input.cityId } });
  if (!c) throw badRequest('Unknown city');
  return { cityId: c.id, pincode: input.pincode ?? null, lat: c.lat, lng: c.lng };
}

export async function recordStatus(db: Db, listing: Pick<Listing, 'id' | 'status'>, to: ListingStatus, actorId: string | null, note?: string) {
  await db.listingStatusHistory.create({ data: { listingId: listing.id, fromStatus: listing.status, toStatus: to, actorId, note } });
}

export async function createListing(
  owner: { kind: 'INDIVIDUAL'; userId: string } | { kind: 'DEALER'; dealerId: string; userId: string },
  input: ListingInput,
) {
  const v = await resolveVariant(input.variantId);
  if (owner.kind === 'INDIVIDUAL' && input.type === 'NEW') throw badRequest('Individual sellers can only list used vehicles');
  if (owner.kind === 'DEALER' && !input.branchId) throw badRequest('Select the branch that holds this vehicle');
  const loc = await resolveLocation(input, owner.kind === 'DEALER' ? owner.dealerId : undefined);
  const model = v.generation.model;
  const title = `${input.year} ${model.brand.name} ${model.name} ${v.name}`;
  const isNew = input.type === 'NEW';

  if (owner.kind === 'DEALER') await assertPlanListingLimit(owner.dealerId);
  if (owner.kind === 'DEALER' && input.externalRef) {
    const dup = await prisma.listing.findFirst({ where: { dealerId: owner.dealerId, externalRef: input.externalRef } });
    if (dup) throw conflict(`Stock reference ${input.externalRef} already exists`);
  }

  const listing = await prisma.$transaction(async (tx) => {
    const l = await tx.listing.create({
      data: {
        slug: uniqueSlug(title),
        type: input.type,
        sellerType: owner.kind,
        dealerId: owner.kind === 'DEALER' ? owner.dealerId : null,
        sellerUserId: owner.kind === 'INDIVIDUAL' ? owner.userId : null,
        branchId: 'branchId' in loc ? loc.branchId : null,
        variantId: v.id,
        brandId: model.brandId,
        modelId: model.id,
        fuel: v.fuel,
        transmission: v.transmission,
        bodyType: model.bodyType,
        title,
        description: input.description,
        year: input.year,
        kmDriven: isNew ? 0 : input.kmDriven,
        ownerCount: isNew ? 0 : input.ownerCount,
        color: input.color,
        registrationState: input.registrationState,
        registrationNumber: input.registrationNumber ? encrypt(input.registrationNumber) : null,
        vin: input.vin ? encrypt(input.vin) : null,
        registrationHash: blindIndex('registration', input.registrationNumber),
        vinHash: blindIndex('vin', input.vin),
        insuranceValidTill: input.insuranceValidTill,
        pricePaise: rupeesToPaise(input.price),
        priceKind: 'VERIFIED',
        negotiable: input.negotiable,
        stockCount: isNew ? input.stockCount : 1,
        externalRef: input.externalRef,
        cityId: loc.cityId,
        pincode: loc.pincode,
        lat: loc.lat,
        lng: loc.lng,
        status: 'DRAFT',
      },
    });
    await tx.listingPriceHistory.create({ data: { listingId: l.id, pricePaise: l.pricePaise, priceKind: l.priceKind } });
    await recordStatus(tx, { id: l.id, status: null as unknown as ListingStatus }, 'DRAFT', owner.userId, 'Created');
    return l;
  });
  await audit({ actorId: owner.userId, action: 'listing.create', entityType: 'Listing', entityId: listing.id, after: { title, sellerType: owner.kind } });
  return listing;
}

export async function updateListing(listing: StoredListing, input: z.infer<typeof listingPatch>, actorId: string) {
  const data: Prisma.ListingUncheckedUpdateInput = {};
  let needsReview = false;
  if (input.variantId && input.variantId !== listing.variantId) {
    const v = await resolveVariant(input.variantId);
    Object.assign(data, {
      variantId: v.id,
      brandId: v.generation.model.brandId,
      modelId: v.generation.model.id,
      fuel: v.fuel,
      transmission: v.transmission,
      bodyType: v.generation.model.bodyType,
    });
  }
  if (input.branchId || input.cityId || input.pincode) Object.assign(data, await resolveLocation(input, listing.dealerId ?? undefined));
  for (const k of ['year', 'kmDriven', 'ownerCount', 'color', 'registrationState', 'insuranceValidTill', 'negotiable', 'description', 'stockCount', 'externalRef'] as const) {
    if (input[k] !== undefined) (data as Record<string, unknown>)[k] = input[k];
  }
  if (input.registrationNumber !== undefined) {
    data.registrationNumber = input.registrationNumber ? encrypt(input.registrationNumber) : null;
    data.registrationHash = blindIndex('registration', input.registrationNumber);
  }
  if (input.vin !== undefined) {
    data.vin = input.vin ? encrypt(input.vin) : null;
    data.vinHash = blindIndex('vin', input.vin);
  }
  const newPrice = input.price !== undefined ? rupeesToPaise(input.price) : null;
  if (newPrice !== null && newPrice !== listing.pricePaise) data.pricePaise = newPrice;
  if (listing.status === 'ACTIVE' && EDITABLE_WHEN_LIVE_TRIGGERS_REVIEW.some((k) => input[k] !== undefined && listing.type === 'USED')) needsReview = true;

  const updated = await prisma.$transaction(async (tx) => {
    if (needsReview) {
      data.status = 'PENDING_APPROVAL';
      await recordStatus(tx, listing, 'PENDING_APPROVAL', actorId, 'Edited while live — re-review required');
    }
    if (data.year || data.variantId) {
      const v = await tx.variant.findUniqueOrThrow({ where: { id: (data.variantId as string) ?? listing.variantId }, include: { generation: { include: { model: { include: { brand: true } } } } } });
      data.title = `${(data.year as number) ?? listing.year} ${v.generation.model.brand.name} ${v.generation.model.name} ${v.name}`;
    }
    const u = await tx.listing.update({ where: { id: listing.id }, data });
    if (data.pricePaise !== undefined) await tx.listingPriceHistory.create({ data: { listingId: u.id, pricePaise: u.pricePaise, priceKind: u.priceKind } });
    return u;
  });
  // Re-assess when something fraud checks look at changes on a listing that is live or in review.
  const riskRelevant = data.pricePaise !== undefined || input.registrationNumber !== undefined || input.vin !== undefined || needsReview;
  if (riskRelevant && LIVE_OR_REVIEW.includes(updated.status)) await assessListing(updated);
  await audit({ actorId, action: 'listing.update', entityType: 'Listing', entityId: listing.id, before: listing, after: updated });
  await enqueue('search.index', { listingId: listing.id });
  return updated;
}

async function assertPlanListingLimit(dealerId: string) {
  const sub = await prisma.subscription.findFirst({ where: { dealerId, status: 'ACTIVE', currentPeriodEnd: { gt: new Date() } }, include: { plan: true } });
  const max = sub?.plan.maxListings ?? 5; // free allowance without a plan
  const live = await prisma.listing.count({ where: { dealerId, status: { in: ['ACTIVE', 'PENDING_APPROVAL', 'DRAFT'] } } });
  if (live >= max) throw forbidden(`Your plan allows ${max} listings. Upgrade to add more.`, 'PLAN_LIMIT');
}

/**
 * Submit for publication.
 * Rule 1: every USED listing needs admin approval.
 * Rule 2: dealers must be verified before publishing.
 * Rule 9: NEW inventory follows the configurable approval policy.
 */
export async function submitListing(listing: StoredListing, actorId: string) {
  if (!['DRAFT', 'REJECTED', 'INACTIVE', 'EXPIRED'].includes(listing.status)) throw conflict(`A ${listing.status.toLowerCase()} listing cannot be submitted`);
  const photos = await prisma.listingPhoto.count({ where: { listingId: listing.id } });
  if (photos < 1) throw unprocessable('Add at least one photo before submitting', 'PHOTOS_REQUIRED');

  if (listing.sellerType === 'INDIVIDUAL') {
    const seller = await prisma.user.findUniqueOrThrow({ where: { id: listing.sellerUserId! } });
    if (!seller.phoneVerifiedAt) throw forbidden('Verify your mobile number before submitting a listing', 'PHONE_NOT_VERIFIED');
    const rc = await prisma.document.count({ where: { listingId: listing.id, type: 'RC', status: { not: 'REJECTED' } } });
    if (!rc) throw unprocessable('Upload the vehicle registration certificate (RC)', 'OWNERSHIP_DOCUMENT_REQUIRED');
  } else {
    const dealer = await prisma.dealer.findUniqueOrThrow({ where: { id: listing.dealerId! } });
    if (dealer.status !== 'VERIFIED') throw forbidden('Your dealership must be verified before publishing listings', 'DEALER_NOT_VERIFIED');
  }

  // Fraud monitoring: score the listing before any approval decision.
  const risk = await assessListing(listing);
  const holdScore = await getSetting('fraud.holdScore');

  let autoApprove = false;
  if (listing.type === 'NEW' && listing.sellerType === 'DEALER') {
    const policy = await getSetting('inventory.newApprovalPolicy');
    if (policy === 'AUTO') autoApprove = true;
    if (policy === 'TRUSTED_AUTO') {
      const min = await getSetting('inventory.trustedDealerMinApproved');
      const approved = await prisma.listing.count({ where: { dealerId: listing.dealerId, approvedAt: { not: null } } });
      autoApprove = approved >= min;
    }
  }
  const held = autoApprove && risk.score >= holdScore;
  if (autoApprove && !held) return publish(listing, null, 'Auto-approved by inventory policy');

  const updated = await prisma.$transaction(async (tx) => {
    await recordStatus(tx, listing, 'PENDING_APPROVAL', actorId, held ? `Submitted; held for review (risk score ${risk.score})` : 'Submitted for approval');
    return tx.listing.update({ where: { id: listing.id }, data: { status: 'PENDING_APPROVAL', rejectionReason: null } });
  });
  await audit({ actorId, action: 'listing.submit', entityType: 'Listing', entityId: listing.id });
  return updated;
}

export async function publish(listing: StoredListing, approverId: string | null, note = 'Approved') {
  const expiryDays = await getSetting('listings.expiryDays');
  const updated = await prisma.$transaction(async (tx) => {
    await recordStatus(tx, listing, 'ACTIVE', approverId, note);
    return tx.listing.update({
      where: { id: listing.id },
      data: {
        status: 'ACTIVE',
        approvedById: approverId,
        approvedAt: new Date(),
        publishedAt: listing.publishedAt ?? new Date(),
        expiresAt: listing.type === 'USED' ? new Date(Date.now() + expiryDays * 86400_000) : null,
        rejectionReason: null,
      },
    });
  });
  await audit({ actorId: approverId, action: approverId ? 'listing.approve' : 'listing.auto_approve', entityType: 'Listing', entityId: listing.id, before: { status: listing.status }, after: { status: 'ACTIVE' } });
  await enqueue('search.index', { listingId: listing.id });
  await notifyOwner(updated, 'listing.approved', 'Your listing is live', `${updated.title} is now visible to buyers.`);
  await enqueue('savedSearch.match', { listingId: listing.id });
  return updated;
}

export async function reject(listing: StoredListing, approverId: string, reason: string) {
  if (listing.status !== 'PENDING_APPROVAL') throw conflict('Only listings awaiting approval can be rejected');
  const updated = await prisma.$transaction(async (tx) => {
    await recordStatus(tx, listing, 'REJECTED', approverId, reason);
    return tx.listing.update({ where: { id: listing.id }, data: { status: 'REJECTED', rejectionReason: reason } });
  });
  await audit({ actorId: approverId, action: 'listing.reject', entityType: 'Listing', entityId: listing.id, after: { reason } });
  await notifyOwner(updated, 'listing.rejected', 'Your listing needs changes', `${updated.title}: ${reason}`);
  return updated;
}

const OWNER_TRANSITIONS: Record<string, ListingStatus[]> = {
  ACTIVE: ['SOLD', 'INACTIVE'],
  PENDING_APPROVAL: ['DRAFT'],
  INACTIVE: ['SOLD'],
};

export async function changeStatusByOwner(listing: StoredListing, to: ListingStatus, actorId: string) {
  if (!(OWNER_TRANSITIONS[listing.status] ?? []).includes(to)) throw conflict(`Cannot change a ${listing.status} listing to ${to}`);
  const updated = await prisma.$transaction(async (tx) => {
    await recordStatus(tx, listing, to, actorId);
    return tx.listing.update({ where: { id: listing.id }, data: { status: to, ...(to === 'SOLD' ? { availability: 'SOLD' as Availability } : {}) } });
  });
  await enqueue('search.index', { listingId: listing.id });
  return updated;
}

async function notifyOwner(listing: StoredListing, template: string, title: string, body: string) {
  const data = { listingId: listing.id, url: listing.sellerType === 'DEALER' ? `/dealer/inventory` : `/account/listings` };
  if (listing.sellerUserId) return notify(listing.sellerUserId, { template, title, body, data, channels: ['EMAIL', 'SMS'] });
  if (listing.dealerId) {
    const owners = await prisma.dealerMember.findMany({ where: { dealerId: listing.dealerId, role: { in: ['OWNER', 'MANAGER'] }, isActive: true } });
    for (const o of owners) await notify(o.userId, { template, title, body, data });
  }
}

// ─────────── Photos & documents ───────────

const IMAGE_TYPES = /^image\/(jpeg|png|webp|avif)$/;
const DOC_TYPES = /^(application\/pdf|image\/(jpeg|png|webp))$/;
export const photoUpload = { field: 'photos', maxCount: 10, maxSizeMb: 8, accept: IMAGE_TYPES };
export const docUpload = { field: 'file', maxCount: 1, maxSizeMb: 10, accept: DOC_TYPES };

/** Magic-byte check so a renamed executable can't pass as an image/PDF. */
function sniff(buf: Buffer): string | null {
  if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buf.subarray(4, 12).toString().startsWith('ftypavi')) return 'image/avif';
  if (buf.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
  return null;
}

export async function addPhotos(listing: StoredListing, files: Express.Multer.File[]) {
  if (!files.length) throw badRequest('No photos uploaded');
  const max = await getSetting('listings.maxPhotos');
  const existing = await prisma.listingPhoto.count({ where: { listingId: listing.id } });
  if (existing + files.length > max) throw badRequest(`A listing can have at most ${max} photos`);
  const created = [];
  for (const [i, f] of files.entries()) {
    const type = sniff(f.buffer);
    if (!type?.startsWith('image/')) throw badRequest(`${f.originalname} is not a valid image`);
    const ext = type.split('/')[1];
    const obj = await putObject(`listings/${listing.id}/${createHash('sha256').update(f.buffer).digest('hex').slice(0, 24)}.${ext}`, f.buffer, { private: false, contentType: type });
    created.push(await prisma.listingPhoto.create({ data: { listingId: listing.id, url: obj.url!, sortOrder: existing + i } }));
  }
  await enqueue('search.index', { listingId: listing.id });
  return created;
}

export async function storeDocument(ownerId: string, file: Express.Multer.File | undefined, type: DocumentType, link: { listingId?: string; dealerId?: string }) {
  if (!file) throw badRequest('No file uploaded');
  const mime = sniff(file.buffer);
  if (!mime) throw badRequest('Upload a PDF, JPEG, PNG or WEBP file');
  const sha256 = createHash('sha256').update(file.buffer).digest('hex');
  const scope = link.listingId ? `listings/${link.listingId}` : `dealers/${link.dealerId}`;
  const obj = await putObject(`${scope}/${type.toLowerCase()}-${sha256.slice(0, 16)}-${Date.now()}`, file.buffer, { private: true, contentType: mime });
  const doc = await prisma.document.create({
    data: { ownerId, type, storageKey: obj.key, originalName: file.originalname.slice(0, 200), mimeType: mime, sizeBytes: file.size, sha256, ...link },
  });
  await audit({ actorId: ownerId, action: 'document.upload', entityType: 'Document', entityId: doc.id, after: { type, ...link } });
  return { id: doc.id, type: doc.type, status: doc.status, originalName: doc.originalName, createdAt: doc.createdAt };
}

export async function documentLink(docId: string) {
  const d = await prisma.document.findUnique({ where: { id: docId } });
  if (!d) throw notFound('Document');
  return { ...d, url: await signedPrivateUrl(d.storageKey, 300), expiresInSec: 300 };
}

// ─────────── Serialisation ───────────

export const listingCardSelect = {
  id: true,
  slug: true,
  type: true,
  sellerType: true,
  title: true,
  year: true,
  kmDriven: true,
  ownerCount: true,
  fuel: true,
  transmission: true,
  bodyType: true,
  pricePaise: true,
  priceKind: true,
  negotiable: true,
  availability: true,
  status: true,
  featuredUntil: true,
  publishedAt: true,
  lat: true,
  lng: true,
  city: { select: { id: true, name: true, slug: true } },
  dealer: { select: { id: true, displayName: true, slug: true, ratingAvg: true, status: true } },
  photos: { select: { url: true }, orderBy: { sortOrder: 'asc' as const }, take: 1 },
} satisfies Prisma.ListingSelect;

export type ListingCard = Prisma.ListingGetPayload<{ select: typeof listingCardSelect }>;

export function toCard(l: ListingCard) {
  const { photos, ...rest } = l;
  return { ...rest, photoUrl: photos[0]?.url ?? null, isFeatured: !!l.featuredUntil && l.featuredUntil > new Date() };
}

/** Owner/admin view that includes decrypted private fields. */
export function withPrivateFields<T extends { registrationNumber: string | null; vin: string | null }>(l: T) {
  return {
    ...l,
    registrationNumber: l.registrationNumber ? decrypt(l.registrationNumber) : null,
    vin: l.vin ? decrypt(l.vin) : null,
  };
}

/** Public view: strip private fields. */
export function publicListing<T extends { registrationNumber: string | null; vin: string | null }>(l: T) {
  const { registrationNumber, vin, ...rest } = l;
  return { ...rest, registrationMasked: registrationNumber ? `${decrypt(registrationNumber).slice(0, 4)}XXXX` : null, hasVin: !!vin };
}
