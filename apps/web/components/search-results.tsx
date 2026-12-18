import { Suspense } from 'react';
import { sfetch } from '@/lib/server';
import { getT } from '@/lib/locale';
import { ListingCard, type ListingCardData } from './listing-card';
import { CardActions, CompareTray } from './card-actions';
import { PageLinks, SaveSearch, SearchFilters, SortSelect } from './search-filters';
import { AdSlot } from './ad-slot';

export type SP = Record<string, string | string[] | undefined>;

interface Result {
  items: ListingCardData[];
  total: number;
  page: number;
  totalPages: number;
  interpretation: { understood: string[]; remaining: string } | null;
  facets: Record<string, Array<{ value: string; label?: string; count: number }>>;
}

export function toQuery(sp: SP, fixed: Record<string, string> = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) if (typeof v === 'string' && v) q.set(k, v);
  for (const [k, v] of Object.entries(fixed)) q.set(k, v);
  return q;
}

export async function SearchResults({ searchParams, fixed = {}, heading }: { searchParams: SP; fixed?: Record<string, string>; heading: string }) {
  const { t } = await getT();
  const q = toQuery(searchParams, fixed);
  if (!q.has('pageSize')) q.set('pageSize', '24');
  const [data, brands, cities] = await Promise.all([
    sfetch<Result>(`/listings?${q.toString()}`, { revalidate: 30 }),
    sfetch<Array<{ name: string; slug: string }>>('/catalog/brands', { revalidate: 3600 }),
    sfetch<Array<{ name: string; nameHi: string | null; slug: string }>>('/geo/cities', { revalidate: 3600 }),
  ]);
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 pb-24">
      <h1 className="h1">{heading}</h1>
      <div className="mt-6 grid gap-6 lg:grid-cols-[280px_1fr]">
        <aside>
          <Suspense>
            <SearchFilters brands={brands ?? []} cities={cities ?? []} facets={data?.facets} locked={Object.keys(fixed)} />
          </Suspense>
        </aside>
        <section aria-live="polite">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="font-medium">{data ? t('search.results', { n: data.total }) : 'Search is unavailable right now. Please try again.'}</p>
            <div className="flex items-center gap-2">
              <Suspense>
                <SaveSearch fixed={fixed} />
                <SortSelect />
              </Suspense>
            </div>
          </div>
          {data?.interpretation && data.interpretation.understood.length > 0 && (
            <p className="mb-4 flex flex-wrap items-center gap-1.5 text-sm">
              <span className="text-slate-500">{t('search.understood')}:</span>
              {data.interpretation.understood.map((u) => <span key={u} className="chip chip-on">{u}</span>)}
            </p>
          )}
          <div className="mb-4">
            <AdSlot placement="SEARCH_TOP" />
          </div>
          {data && data.items.length === 0 && <div className="card p-8 text-center text-slate-600">{t('search.empty')}</div>}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {data?.items.map((l) => <ListingCard key={l.id} l={l} action={<CardActions id={l.id} title={l.title} />} />)}
          </div>
          {data && (
            <Suspense>
              <PageLinks page={data.page} totalPages={data.totalPages} />
            </Suspense>
          )}
        </section>
      </div>
      <CompareTray />
    </div>
  );
}
