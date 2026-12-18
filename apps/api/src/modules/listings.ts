import { z } from 'zod';
import { DocumentType } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { moduleRouter, idParams, zCsv } from '../lib/route.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { getSetting } from '../lib/settings.js';
import { registerJob } from '../lib/queue.js';
import { formatInr } from '../lib/util.js';
import {
  addPhotos,
  changeStatusByOwner,
  createListing,
  docUpload,
  listingCardSelect,
  listingInput,
  listingPatch,
  photoUpload,
  publicListing,
  storeDocument,
  submitListing,
  toCard,
  updateListing,
  withPrivateFields,
} from './listingService.js';
import { buildComparison } from './catalog.js';
import { recommendations, searchListings, searchQuery, type SearchQuery } from './search.js';
import { notify } from './notifications.js';
import { createLead } from './leadService.js';

export const listings = moduleRouter('/listings', 'Listings');
export const me = moduleRouter('/me', 'My account');

// ─────────────── Public discovery ───────────────

listings.get('/', { summary: 'Search listings (filters, facets, smart query, radius search)', query: searchQuery, auth: 'optional' }, ({ query }) =>
  searchListings(query, { facets: true }),
);

listings.get('/recommended', { summary: 'Personalised recommendations', auth: 'optional' }, ({ user }) => recommendations(user?.id ?? null));

listings.get(
  '/compare',
  { summary: 'Compare listings side by side', query: z.object({ ids: zCsv }) },
  async ({ query }) => {
    const ids = query.ids ?? [];
    const max = await getSetting('compare.maxVehicles');
    if (ids.length < 2) throw badRequest('Select at least two vehicles to compare');
    if (ids.length > max) throw badRequest(`You can compare up to ${max} vehicles`);
    const rows = await prisma.listing.findMany({
      where: { id: { in: ids }, status: 'ACTIVE' },
      include: { variant: true, city: true, photos: { take: 1, orderBy: { sortOrder: 'asc' } } },
    });
    const ordered = ids.map((id) => rows.find((r) => r.id === id)).filter((r): r is (typeof rows)[0] => !!r);
    return buildComparison(
      ordered.map((l) => ({
        id: l.id,
        title: l.title,
        imageUrl: l.photos[0]?.url ?? null,
        pricePaise: l.pricePaise,
        priceLabel: 'Price',
        variant: l.variant,
        extra: { Type: l.type, Year: l.year, 'Kilometres driven': l.kmDriven, Owners: l.ownerCount, City: l.city.name },
      })),
    );
  },
);

listings.get('/:slug', { summary: 'Listing detail', auth: 'optional', params: z.object({ slug: z.string().max(120) }) }, async ({ params, user }) => {
  const l = await prisma.listing.findUnique({
    where: { slug: params.slug },
    include: {
      photos: { orderBy: { sortOrder: 'asc' } },
      variant: { include: { generation: { include: { model: { include: { brand: true } } } } } },
      city: { include: { state: true } },
      dealer: { select: { id: true, displayName: true, slug: true, ratingAvg: true, ratingCount: true, status: true, logoUrl: true, phone: true, whatsapp: true } },
      branch: true,
      priceHistory: { orderBy: { createdAt: 'asc' }, select: { pricePaise: true, priceKind: true, createdAt: true } },
      inspections: { where: { report: { isPublished: true } }, include: { report: true }, take: 1, orderBy: { createdAt: 'desc' } },
      seller: { select: { name: true, createdAt: true } },
    },
  });
  if (!l) throw notFound('Listing');
  const isOwner = !!user && (l.sellerUserId === user.id || (l.dealerId && (await prisma.dealerMember.count({ where: { dealerId: l.dealerId, userId: user.id, isActive: true } }))));
  const isStaff = !!user && (user.permissions.has('listings.read') || user.permissions.has('*'));
  const isPublic = l.status === 'ACTIVE' && (!l.dealer || l.dealer.status === 'VERIFIED');
  if (!isPublic && !isOwner && !isStaff) throw notFound('Listing');

  if (isPublic && !isOwner) {
    await prisma.listing.update({ where: { id: l.id }, data: { viewCount: { increment: 1 } } });
    await prisma.listingView.create({ data: { listingId: l.id, userId: user?.id } });
  }
  const similar = await prisma.listing.findMany({
    where: { status: 'ACTIVE', id: { not: l.id }, modelId: l.modelId, type: l.type },
    select: listingCardSelect,
    take: 8,
    orderBy: { publishedAt: 'desc' },
  });
  const favourite = user ? !!(await prisma.favourite.findUnique({ where: { userId_listingId: { userId: user.id, listingId: l.id } } })) : false;
  // Dealer contact numbers are public; individual sellers' numbers are revealed only via POST /contact.
  const { seller, dealer, branch, ...rest } = l;
  const base = isOwner || isStaff ? withPrivateFields(rest) : publicListing(rest);
  return {
    ...base,
    dealer: dealer ? { ...dealer, phone: branch?.phone ?? dealer.phone, whatsapp: branch?.whatsapp ?? dealer.whatsapp } : null,
    branch: branch ? { id: branch.id, name: branch.name, address: branch.address, lat: branch.lat, lng: branch.lng, hours: branch.hours } : null,
    seller: seller ? { name: seller.name?.split(' ')[0] ?? 'Seller', memberSince: seller.createdAt } : null,
    inspectionReport: l.inspections[0]?.report ?? null,
    similar: similar.map(toCard),
    isFavourite: favourite,
    viewer: { isOwner: !!isOwner, isStaff },
  };
});

listings.post(
  '/:id/contact',
  {
    summary: 'Reveal seller phone/WhatsApp (verified mobile required; records a lead)',
    phoneVerified: true,
    rateLimit: { max: 30, windowSec: 3600, key: 'user' },
    params: idParams,
    body: z.object({ channel: z.enum(['PHONE', 'WHATSAPP']) }),
  },
  async ({ params, body, me }) => {
    const l = await prisma.listing.findFirst({ where: { id: params.id, status: 'ACTIVE' }, include: { seller: true, dealer: true, branch: true } });
    if (!l) throw notFound('Listing');
    const phone = l.sellerType === 'DEALER' ? (l.branch?.phone ?? l.dealer!.phone) : l.seller!.phone;
    const whatsapp = l.sellerType === 'DEALER' ? (l.branch?.whatsapp ?? l.dealer!.whatsapp ?? phone) : phone;
    // De-duplicate: one callback lead per customer per listing per day.
    const recent = await prisma.lead.findFirst({ where: { customerId: me.id, listingId: l.id, createdAt: { gt: new Date(Date.now() - 86400_000) } } });
    if (!recent) {
      await createLead({ customerId: me.id, type: 'CALLBACK', listingId: l.id, name: me.name ?? 'Customer', phone: me.phone!, message: `Customer viewed your ${body.channel === 'PHONE' ? 'phone number' : 'WhatsApp'}`, source: body.channel.toLowerCase() });
    }
    const text = encodeURIComponent(`Hi, I'm interested in your ${l.title} listed on CarMarket for ${formatInr(l.pricePaise)}.`);
    return {
      phone,
      whatsappUrl: whatsapp ? `https://wa.me/${whatsapp.replace(/\D/g, '')}?text=${text}` : null,
    };
  },
);

// ─────────────── My account: favourites, saved searches, enquiries, recent ───────────────

me.get('/favourites', { summary: 'Saved vehicles', auth: 'required' }, async ({ me: u }) => {
  const favs = await prisma.favourite.findMany({ where: { userId: u.id }, orderBy: { createdAt: 'desc' }, include: { listing: { select: listingCardSelect } } });
  return favs.map((f) => ({ ...toCard(f.listing), savedAt: f.createdAt }));
});

me.put('/favourites/:id', { summary: 'Save a vehicle', auth: 'required', params: idParams }, async ({ me: u, params }) => {
  const l = await prisma.listing.findUnique({ where: { id: params.id } });
  if (!l) throw notFound('Listing');
  await prisma.favourite.upsert({ where: { userId_listingId: { userId: u.id, listingId: l.id } }, update: {}, create: { userId: u.id, listingId: l.id } });
  return { saved: true };
});

me.delete('/favourites/:id', { summary: 'Remove a saved vehicle', auth: 'required', params: idParams }, async ({ me: u, params }) => {
  await prisma.favourite.deleteMany({ where: { userId: u.id, listingId: params.id } });
});

me.get('/recently-viewed', { summary: 'Recently viewed listings', auth: 'required' }, async ({ me: u }) => {
  const views = await prisma.listingView.findMany({ where: { userId: u.id }, orderBy: { createdAt: 'desc' }, take: 60, include: { listing: { select: listingCardSelect } } });
  const seen = new Set<string>();
  return views.filter((v) => !seen.has(v.listingId) && seen.add(v.listingId)).slice(0, 20).map((v) => toCard(v.listing));
});

const savedSearchBody = z.object({ name: z.string().min(1).max(80), query: searchQuery.partial().omit({ page: true, pageSize: true }), notify: z.boolean().default(true) });

me.get('/saved-searches', { summary: 'Saved searches', auth: 'required' }, ({ me: u }) => prisma.savedSearch.findMany({ where: { userId: u.id }, orderBy: { createdAt: 'desc' } }));

me.post('/saved-searches', { summary: 'Save a search', auth: 'required', body: savedSearchBody, status: 201 }, async ({ me: u, body }) => {
  if ((await prisma.savedSearch.count({ where: { userId: u.id } })) >= 25) throw badRequest('You can keep up to 25 saved searches');
  return prisma.savedSearch.create({ data: { userId: u.id, name: body.name, query: body.query as object, notify: body.notify } });
});

me.patch('/saved-searches/:id', { summary: 'Update a saved search', auth: 'required', params: idParams, body: savedSearchBody.partial() }, async ({ me: u, params, body }) => {
  const s = await prisma.savedSearch.findFirst({ where: { id: params.id, userId: u.id } });
  if (!s) throw notFound('Saved search');
  return prisma.savedSearch.update({ where: { id: s.id }, data: { ...body, query: (body.query ?? s.query) as object } });
});

me.delete('/saved-searches/:id', { summary: 'Delete a saved search', auth: 'required', params: idParams }, async ({ me: u, params }) => {
  await prisma.savedSearch.deleteMany({ where: { id: params.id, userId: u.id } });
});

/** When a listing goes live, alert users whose saved searches match it. */
registerJob('savedSearch.match', async ({ listingId }: { listingId: string }) => {
  const searches = await prisma.savedSearch.findMany({ where: { notify: true }, take: 10_000 });
  const listing = await prisma.listing.findUnique({ where: { id: listingId } });
  if (!listing) return;
  for (const s of searches) {
    if (s.userId === listing.sellerUserId) continue;
    const q = searchQuery.parse({ ...(s.query as object), page: 1, pageSize: 1 }) as SearchQuery;
    const { buildWhere } = await import('./search.js');
    const hit = await prisma.listing.count({ where: { AND: [buildWhere(q, null), { id: listingId }] } });
    if (hit) {
      await notify(s.userId, {
        template: 'savedSearch.match',
        title: `New match for “${s.name}”`,
        body: `${listing.title} — ${formatInr(listing.pricePaise)}`,
        data: { url: `/cars/${listing.slug}`, listingId },
        channels: ['PUSH', 'EMAIL'],
      });
      await prisma.savedSearch.update({ where: { id: s.id }, data: { lastNotifiedAt: new Date() } });
    }
  }
});

// ─────────────── Individual sellers: my listings ───────────────

async function ownListing(userId: string, id: string) {
  const l = await prisma.listing.findFirst({ where: { id, sellerUserId: userId } });
  if (!l) throw notFound('Listing');
  return l;
}

me.get('/listings', { summary: 'My used-car listings', auth: 'required' }, async ({ me: u }) => {
  const rows = await prisma.listing.findMany({
    where: { sellerUserId: u.id },
    orderBy: { createdAt: 'desc' },
    include: { photos: { take: 1, orderBy: { sortOrder: 'asc' } }, documents: { select: { id: true, type: true, status: true } }, _count: { select: { leads: true, favourites: true } } },
  });
  return rows.map((r) => withPrivateFields(r));
});

me.get('/listings/:id', { summary: 'My listing (with private fields)', auth: 'required', params: idParams }, async ({ me: u, params }) => {
  const l = await prisma.listing.findFirst({
    where: { id: params.id, sellerUserId: u.id },
    include: { photos: { orderBy: { sortOrder: 'asc' } }, documents: { select: { id: true, type: true, status: true, originalName: true, reviewNote: true } }, statusHistory: { orderBy: { createdAt: 'desc' } } },
  });
  if (!l) throw notFound('Listing');
  return withPrivateFields(l);
});

me.post(
  '/listings',
  { summary: 'Create a used-car listing (draft)', auth: 'required', status: 201, body: listingInput.omit({ type: true, branchId: true, stockCount: true, externalRef: true }) },
  async ({ me: u, body }) => withPrivateFields(await createListing({ kind: 'INDIVIDUAL', userId: u.id }, { ...body, type: 'USED', stockCount: 1 })),
);

me.patch('/listings/:id', { summary: 'Edit my listing', auth: 'required', params: idParams, body: listingPatch.omit({ type: true, branchId: true }) }, async ({ me: u, params, body }) => {
  const l = await ownListing(u.id, params.id);
  if (['SOLD'].includes(l.status)) throw forbidden('Sold listings cannot be edited');
  return withPrivateFields(await updateListing(l, body, u.id));
});

me.post('/listings/:id/photos', { summary: 'Upload photos', auth: 'required', params: idParams, upload: photoUpload, status: 201 }, async ({ me: u, params, files }) =>
  addPhotos(await ownListing(u.id, params.id), files),
);

me.delete('/listings/:id/photos/:photoId', { summary: 'Delete a photo', auth: 'required', params: z.object({ id: z.uuid(), photoId: z.uuid() }) }, async ({ me: u, params }) => {
  await ownListing(u.id, params.id);
  await prisma.listingPhoto.deleteMany({ where: { id: params.photoId, listingId: params.id } });
});

me.post(
  '/listings/:id/documents',
  { summary: 'Upload an ownership document (RC, insurance, PUC) to private storage', auth: 'required', params: idParams, upload: docUpload, query: z.object({ type: z.enum(DocumentType) }), status: 201 },
  async ({ me: u, params, files, query }) => {
    await ownListing(u.id, params.id);
    return storeDocument(u.id, files[0], query.type, { listingId: params.id });
  },
);

me.post('/listings/:id/submit', { summary: 'Submit for admin approval', auth: 'required', params: idParams }, async ({ me: u, params }) =>
  submitListing(await ownListing(u.id, params.id), u.id),
);

me.post(
  '/listings/:id/status',
  { summary: 'Mark sold / deactivate', auth: 'required', params: idParams, body: z.object({ status: z.enum(['SOLD', 'INACTIVE', 'DRAFT']) }) },
  async ({ me: u, params, body }) => changeStatusByOwner(await ownListing(u.id, params.id), body.status, u.id),
);
