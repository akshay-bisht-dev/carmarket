import type { Metadata } from 'next';
import Link from 'next/link';
import { BadgeCheck, MapPin, Star } from 'lucide-react';
import { sfetch } from '@/lib/server';

export const metadata: Metadata = { title: 'Verified car dealers', description: 'Find verified new and used car dealers near you with ratings, branches and live stock.', alternates: { canonical: '/dealers' } };

interface D { id: string; displayName: string; slug: string; ratingAvg: number; ratingCount: number; brandsSold: string[]; branches: Array<{ name: string; city: { name: string; slug: string } }>; activeListings: number }

export default async function Dealers({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as Array<[string, string]>);
  const [dealers, cities, brands] = await Promise.all([
    sfetch<D[]>(`/dealers?${q}`),
    sfetch<Array<{ name: string; slug: string }>>('/geo/cities'),
    sfetch<Array<{ name: string; slug: string }>>('/catalog/brands'),
  ]);
  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <h1 className="h1">Verified dealers</h1>
      <form className="mt-4 flex flex-wrap gap-2" action="/dealers">
        <input name="q" defaultValue={sp.q} className="input max-w-xs" placeholder="Dealer name" />
        <select name="city" defaultValue={sp.city ?? ''} className="input max-w-[12rem]">
          <option value="">All cities</option>
          {cities?.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
        <select name="brand" defaultValue={sp.brand ?? ''} className="input max-w-[12rem]">
          <option value="">All brands</option>
          {brands?.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
        <button className="btn btn-primary">Search</button>
      </form>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {dealers?.map((d) => (
          <Link key={d.id} href={`/dealers/${d.slug}`} className="card p-5 hover:border-brand-500">
            <p className="flex items-center gap-1 text-lg font-semibold">{d.displayName} <BadgeCheck size={18} className="text-brand-600" aria-label="Verified" /></p>
            {d.ratingCount > 0 && <p className="flex items-center gap-1 text-sm"><Star size={14} className="fill-amber-400 text-amber-400" /> {d.ratingAvg} ({d.ratingCount})</p>}
            <p className="mt-2 flex items-center gap-1 text-sm text-slate-600"><MapPin size={14} /> {[...new Set(d.branches.map((b) => b.city.name))].join(', ')} · {d.branches.length} branches</p>
            <p className="mt-1 text-sm text-slate-600">{d.activeListings} cars in stock</p>
          </Link>
        ))}
      </div>
      {dealers?.length === 0 && <p className="card mt-6 p-8 text-center">No dealers match your search.</p>}
    </div>
  );
}
