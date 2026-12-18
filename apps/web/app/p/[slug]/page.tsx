import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { sfetch } from '@/lib/server';
import { getLocale } from '@/lib/locale';
import { Markdown } from '@/lib/markdown';

type Page = { title: string; body: string; metaDescription?: string | null; updatedAt: string };
const load = async (slug: string) => {
  const locale = await getLocale();
  return (await sfetch<Page>(`/cms/pages/${slug}?locale=${locale}`, { revalidate: 300 })) ?? (await sfetch<Page>(`/cms/pages/${slug}`, { revalidate: 300 }));
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await load((await params).slug);
  return p ? { title: p.title, description: p.metaDescription ?? undefined } : {};
}

export default async function CmsPage({ params }: { params: Promise<{ slug: string }> }) {
  const p = await load((await params).slug);
  if (!p) notFound();
  return (
    <article className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="h1 mb-6">{p.title}</h1>
      <Markdown source={p.body} />
    </article>
  );
}
