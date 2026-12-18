'use client';

import { useState } from 'react';
import Link from 'next/link';
import { date } from '@/lib/format';
import { Badge } from '@/components/ui';
import { CrudSection, PageHead } from '@/components/admin/kit';
import { opts, type FieldSpec } from '@/components/admin/spec-form';

/* eslint-disable @typescript-eslint/no-explicit-any */
const common: FieldSpec[] = [
  { name: 'locale', label: 'Language', type: 'select', required: true, options: [{ value: 'en', label: 'English' }, { value: 'hi', label: 'हिन्दी (Hindi)' }] },
  { name: 'status', label: 'Status', type: 'select', required: true, options: opts(['DRAFT', 'PUBLISHED', 'ARCHIVED']) },
];
const clean = (b: Record<string, any>) => Object.fromEntries(Object.entries(b).filter(([, v]) => v !== '' && v !== null));
const fill = (r: any) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v ?? '']));

export default function AdminCms() {
  const [tab, setTab] = useState<'pages' | 'articles' | 'banners'>('articles');
  return (
    <div>
      <PageHead title="Content" sub="Static pages, articles and home-page banners, in English and Hindi. Bodies use Markdown.">
        <div className="flex rounded-lg border border-slate-200 p-0.5">
          {(['articles', 'pages', 'banners'] as const).map((t) => <button key={t} className={`rounded-md px-3 py-1.5 text-sm capitalize ${tab === t ? 'bg-brand-50 font-semibold text-brand-700' : 'text-slate-600'}`} onClick={() => setTab(t)}>{t}</button>)}
        </div>
      </PageHead>
      {tab === 'pages' && (
        <CrudSection<any>
          title="Pages"
          listPath="/admin/cms/pages"
          createPath="/admin/cms/pages"
          updatePath={(p) => `/admin/cms/pages/${p.id}`}
          spec={[
            { name: 'title', label: 'Title', required: true },
            { name: 'slug', label: 'Slug (blank = from title)' },
            ...common,
            { name: 'seoTitle', label: 'SEO title (≤70)' },
            { name: 'seoDescription', label: 'SEO description (≤170)', wide: true },
            { name: 'body', label: 'Body (Markdown)', type: 'textarea', required: true },
          ]}
          toInitial={fill}
          toBody={clean}
          cols={[
            ['Title', (p) => <Link className="font-medium text-brand-700" href={`/p/${p.slug}`} target="_blank">{p.title}</Link>],
            ['Slug', (p) => <span className="font-mono text-xs">/p/{p.slug}</span>],
            ['Lang', (p) => p.locale],
            ['Status', (p) => <Badge value={p.status} />],
            ['Updated', (p) => date(p.updatedAt)],
          ]}
        />
      )}
      {tab === 'articles' && (
        <CrudSection<any>
          title="Articles"
          listPath="/admin/cms/articles"
          createPath="/admin/cms/articles"
          updatePath={(a) => `/admin/cms/articles/${a.id}`}
          spec={[
            { name: 'title', label: 'Title', required: true },
            { name: 'slug', label: 'Slug (blank = from title)' },
            ...common,
            { name: 'authorName', label: 'Author' },
            { name: 'coverUrl', label: 'Cover image URL' },
            { name: 'excerpt', label: 'Excerpt', wide: true },
            { name: 'tags', label: 'Tags', type: 'list' },
            { name: 'body', label: 'Body (Markdown)', type: 'textarea', required: true },
          ]}
          toInitial={fill}
          toBody={clean}
          cols={[
            ['Title', (a) => <Link className="font-medium text-brand-700" href={`/articles/${a.slug}`} target="_blank">{a.title}</Link>],
            ['Tags', (a) => <span className="text-xs">{a.tags?.join(', ')}</span>],
            ['Lang', (a) => a.locale],
            ['Status', (a) => <Badge value={a.status} />],
            ['Published', (a) => date(a.publishedAt)],
          ]}
        />
      )}
      {tab === 'banners' && (
        <CrudSection<any>
          title="Banners"
          listPath="/admin/cms/banners"
          createPath="/admin/cms/banners"
          updatePath={(b) => `/admin/cms/banners/${b.id}`}
          spec={[
            { name: 'title', label: 'Headline', required: true },
            { name: 'placement', label: 'Placement', type: 'select', required: true, options: opts(['HOME_HERO']) },
            ...common,
            { name: 'subtitle', label: 'Subtitle', wide: true },
            { name: 'imageUrl', label: 'Image URL', wide: true },
            { name: 'ctaLabel', label: 'Button label' },
            { name: 'ctaUrl', label: 'Button link' },
            { name: 'sortOrder', label: 'Sort order', type: 'number' },
          ]}
          toInitial={fill}
          toBody={clean}
          cols={[
            ['Headline', (b) => <><strong>{b.title}</strong><p className="muted text-xs">{b.subtitle}</p></>],
            ['Placement', (b) => b.placement],
            ['Lang', (b) => b.locale],
            ['Order', (b) => b.sortOrder, 'text-right'],
            ['Status', (b) => <Badge value={b.status} />],
          ]}
        />
      )}
    </div>
  );
}
