import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { moduleRouter, idParams } from '../lib/route.js';
import { notFound } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import { slugify } from '../lib/util.js';

/** Editorial content (cms schema): static pages, articles/news and homepage banners, per locale. */
export const cms = moduleRouter('/cms', 'Content');
export const adminCms = moduleRouter('/admin/cms', 'Admin: content');

const locale = z.object({ locale: z.enum(['en', 'hi']).default('en') });

cms.get('/pages/:slug', { summary: 'Published page', params: z.object({ slug: z.string() }), query: locale }, async ({ params, query }) => {
  const p =
    (await prisma.cmsPage.findFirst({ where: { slug: params.slug, locale: query.locale, status: 'PUBLISHED' } })) ??
    (await prisma.cmsPage.findFirst({ where: { slug: params.slug, locale: 'en', status: 'PUBLISHED' } }));
  if (!p) throw notFound('Page');
  return p;
});

cms.get('/articles', { summary: 'Published articles', query: locale.extend({ tag: z.string().optional(), limit: z.coerce.number().int().min(1).max(50).default(12) }) }, ({ query }) =>
  prisma.cmsArticle.findMany({
    where: { locale: query.locale, status: 'PUBLISHED', ...(query.tag ? { tags: { has: query.tag } } : {}) },
    orderBy: { publishedAt: 'desc' },
    take: query.limit,
    select: { id: true, slug: true, title: true, excerpt: true, coverUrl: true, tags: true, publishedAt: true, authorName: true },
  }),
);

cms.get('/articles/:slug', { summary: 'Article', params: z.object({ slug: z.string() }), query: locale }, async ({ params, query }) => {
  const a = await prisma.cmsArticle.findFirst({ where: { slug: params.slug, locale: query.locale, status: 'PUBLISHED' } });
  if (!a) throw notFound('Article');
  return a;
});

cms.get('/banners', { summary: 'Active banners for a placement', query: locale.extend({ placement: z.string().default('HOME_HERO') }) }, ({ query }) =>
  prisma.cmsBanner.findMany({ where: { placement: query.placement, locale: query.locale, status: 'PUBLISHED' }, orderBy: { sortOrder: 'asc' } }),
);

// ─────────────── Admin ───────────────
const status = z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']);
const pageBody = z.object({ slug: z.string().min(1).max(100).optional(), locale: z.enum(['en', 'hi']).default('en'), title: z.string().min(1).max(200), body: z.string().max(100_000), seoTitle: z.string().max(70).optional(), seoDescription: z.string().max(170).optional(), status: status.default('DRAFT') });
const articleBody = z.object({ slug: z.string().max(120).optional(), locale: z.enum(['en', 'hi']).default('en'), title: z.string().min(1).max(200), excerpt: z.string().max(400).optional(), body: z.string().max(200_000), coverUrl: z.url().optional(), tags: z.array(z.string()).default([]), authorName: z.string().optional(), status: status.default('DRAFT') });
const bannerBody = z.object({ placement: z.string().default('HOME_HERO'), locale: z.enum(['en', 'hi']).default('en'), title: z.string().min(1).max(120), subtitle: z.string().max(240).optional(), imageUrl: z.url().optional(), ctaLabel: z.string().max(40).optional(), ctaUrl: z.string().max(300).optional(), sortOrder: z.number().int().default(0), status: status.default('DRAFT') });

const published = (s?: string) => (s === 'PUBLISHED' ? { publishedAt: new Date() } : {});

adminCms.get('/pages', { summary: 'All pages', permission: 'cms.write' }, () => prisma.cmsPage.findMany({ orderBy: { updatedAt: 'desc' } }));
adminCms.post('/pages', { summary: 'Create page', permission: 'cms.write', body: pageBody, status: 201 }, async ({ body, me }) => {
  const p = await prisma.cmsPage.create({ data: { ...body, slug: body.slug ?? slugify(body.title), ...published(body.status) } });
  await audit({ actorId: me.id, action: 'cms.page_create', entityType: 'CmsPage', entityId: p.id });
  return p;
});
adminCms.patch('/pages/:id', { summary: 'Update page', permission: 'cms.write', params: idParams, body: pageBody.partial() }, async ({ params, body, me }) => {
  const p = await prisma.cmsPage.update({ where: { id: params.id }, data: { ...body, ...published(body.status) } });
  await audit({ actorId: me.id, action: 'cms.page_update', entityType: 'CmsPage', entityId: p.id });
  return p;
});
adminCms.get('/articles', { summary: 'All articles', permission: 'cms.write' }, () => prisma.cmsArticle.findMany({ orderBy: { updatedAt: 'desc' } }));
adminCms.post('/articles', { summary: 'Create article', permission: 'cms.write', body: articleBody, status: 201 }, async ({ body, me }) => {
  const a = await prisma.cmsArticle.create({ data: { ...body, slug: body.slug ?? slugify(body.title), ...published(body.status) } });
  await audit({ actorId: me.id, action: 'cms.article_create', entityType: 'CmsArticle', entityId: a.id });
  return a;
});
adminCms.patch('/articles/:id', { summary: 'Update article', permission: 'cms.write', params: idParams, body: articleBody.partial() }, async ({ params, body, me }) => {
  const a = await prisma.cmsArticle.update({ where: { id: params.id }, data: { ...body, ...published(body.status) } });
  await audit({ actorId: me.id, action: 'cms.article_update', entityType: 'CmsArticle', entityId: a.id });
  return a;
});
adminCms.get('/banners', { summary: 'All banners', permission: 'cms.write' }, () => prisma.cmsBanner.findMany({ orderBy: [{ placement: 'asc' }, { sortOrder: 'asc' }] }));
adminCms.post('/banners', { summary: 'Create banner', permission: 'cms.write', body: bannerBody, status: 201 }, ({ body }) => prisma.cmsBanner.create({ data: body }));
adminCms.patch('/banners/:id', { summary: 'Update banner', permission: 'cms.write', params: idParams, body: bannerBody.partial() }, ({ params, body }) => prisma.cmsBanner.update({ where: { id: params.id }, data: body }));
