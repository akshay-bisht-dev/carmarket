import Link from 'next/link';
import { sfetch } from '@/lib/server';
import { date } from '@/lib/format';

export const metadata = { title: 'Car buying guides & news', alternates: { canonical: '/articles' } };

export default async function Articles() {
  const items = await sfetch<Array<{ slug: string; title: string; excerpt: string; publishedAt: string; tags: string[]; authorName: string }>>('/cms/articles');
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="h1 mb-6">Guides & news</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        {items?.map((a) => (
          <Link key={a.slug} href={`/articles/${a.slug}`} className="card p-5 hover:border-brand-500">
            <p className="text-xs text-slate-500">{date(a.publishedAt)} · {a.tags.join(', ')}</p>
            <p className="mt-1 text-lg font-semibold">{a.title}</p>
            <p className="muted mt-1">{a.excerpt}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
