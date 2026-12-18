import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { sfetch, SITE } from '@/lib/server';
import { date } from '@/lib/format';
import { Markdown } from '@/lib/markdown';

type A = { slug: string; title: string; excerpt: string; body: string; publishedAt: string; authorName: string; coverUrl: string | null };
const load = (slug: string) => sfetch<A>(`/cms/articles/${slug}`, { revalidate: 300 });

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const a = await load((await params).slug);
  return a ? { title: a.title, description: a.excerpt, alternates: { canonical: `/articles/${a.slug}` }, openGraph: { type: 'article', title: a.title, description: a.excerpt } } : {};
}

export default async function Article({ params }: { params: Promise<{ slug: string }> }) {
  const a = await load((await params).slug);
  if (!a) notFound();
  const jsonLd = { '@context': 'https://schema.org', '@type': 'Article', headline: a.title, description: a.excerpt, datePublished: a.publishedAt, author: { '@type': 'Organization', name: a.authorName }, url: `${SITE}/articles/${a.slug}` };
  return (
    <article className="mx-auto max-w-3xl px-4 py-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <p className="muted">{date(a.publishedAt)} · {a.authorName}</p>
      <h1 className="h1 mb-4 mt-1">{a.title}</h1>
      <p className="mb-6 text-lg text-slate-600">{a.excerpt}</p>
      <Markdown source={a.body} />
    </article>
  );
}
