'use client';

import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { inr } from '@/lib/format';
import { useCompare } from '@/lib/hooks';
import { Empty, ErrorNote, Loading } from '@/components/ui';

interface Comparison {
  vehicles: Array<{ id: string; title: string; imageUrl: string | null; pricePaise: number | null; slug?: string }>;
  rows: Array<{ group: string; label: string; values: Array<string | number | null>; differs: boolean }>;
}

export function CompareView() {
  const sp = useSearchParams();
  const router = useRouter();
  const tray = useCompare();
  const variantIds = sp.get('variants');
  const ids = sp.get('ids') ?? (variantIds ? null : tray.items.map((i) => i.id).join(','));
  const [data, setData] = useState<Comparison | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [variants, setVariants] = useState<Array<{ id: string; label: string }>>([]);

  useEffect(() => {
    setErr(null);
    const path = variantIds ? `/catalog/compare?variantIds=${variantIds}` : ids && ids.split(',').filter(Boolean).length >= 2 ? `/listings/compare?ids=${ids}` : null;
    if (!path) return setData(null);
    api<Comparison>(path).then(setData).catch((e) => setErr(errorMessage(e)));
  }, [ids, variantIds]);

  // Variant picker for catalogue comparisons
  useEffect(() => {
    if (variantIds === null) return;
    api<{ items: Array<{ slug: string; name: string; brand: { slug: string; name: string } }> }>('/catalog/models').then(async (r) => {
      const all = await Promise.all(
        r.items.map((m) => api<{ generations: Array<{ variants: Array<{ id: string; name: string }> }> }>(`/catalog/models/${m.brand.slug}/${m.slug}`).then((d) => d.generations.flatMap((g) => g.variants.map((v) => ({ id: v.id, label: `${m.brand.name} ${m.name} ${v.name}` }))))),
      );
      setVariants(all.flat());
    }).catch(() => undefined);
  }, [variantIds === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => {
    const g = new Map<string, Comparison['rows']>();
    data?.rows.filter((r) => !onlyDiff || r.differs).forEach((r) => g.set(r.group, [...(g.get(r.group) ?? []), r]));
    return [...g.entries()];
  }, [data, onlyDiff]);

  const remove = (id: string) => {
    if (variantIds) router.replace(`/compare?variants=${variantIds.split(',').filter((v) => v !== id).join(',')}`);
    else {
      const it = tray.items.find((i) => i.id === id);
      if (it) tray.toggle(it);
      const left = (ids ?? '').split(',').filter((v) => v && v !== id);
      router.replace(left.length ? `/compare?ids=${left.join(',')}` : '/compare');
    }
  };

  if (variantIds === null && (!ids || ids.split(',').filter(Boolean).length < 2))
    return (
      <Empty title="Pick at least two cars to compare">
        Use the compare button on any car, or <Link href="/compare?variants=" className="text-brand-700 underline">compare new-car variants</Link>.
        <div className="mt-4"><Link href="/cars" className="btn btn-primary">Browse cars</Link></div>
      </Empty>
    );

  return (
    <div>
      {variantIds !== null && variants.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <select
            className="input max-w-sm"
            defaultValue=""
            onChange={(e) => {
              const cur = (variantIds ?? '').split(',').filter(Boolean);
              if (e.target.value && !cur.includes(e.target.value)) router.replace(`/compare?variants=${[...cur, e.target.value].slice(0, 4).join(',')}`);
              e.target.value = '';
            }}
          >
            <option value="">+ Add a variant (max 4)</option>
            {variants.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
        </div>
      )}
      {variantIds !== null && variantIds.split(',').filter(Boolean).length < 2 && <p className="muted mb-4">Add at least two variants to compare.</p>}
      <ErrorNote error={err} />
      {!data && !err && variantIds && variantIds.split(',').filter(Boolean).length >= 2 && <Loading />}
      {data && (
        <>
          <label className="mb-3 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} /> Show only differences
          </label>
          <div className="card overflow-x-auto">
            <table className="table min-w-[640px]">
              <thead>
                <tr>
                  <th className="w-48 bg-white" />
                  {data.vehicles.map((v) => (
                    <th key={v.id} className="bg-white normal-case tracking-normal">
                      <div className="relative">
                        <button onClick={() => remove(v.id)} className="absolute right-0 top-0 rounded-full bg-slate-100 p-1" aria-label={`Remove ${v.title}`}><X size={12} /></button>
                        {v.imageUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={v.imageUrl} alt="" className="mb-2 aspect-[4/3] w-full rounded object-cover" />
                        )}
                        <p className="pr-6 text-sm font-semibold text-ink">{v.title}</p>
                        <p className="text-base font-bold text-ink">{inr(v.pricePaise, { compact: true })}</p>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map(([group, rows]) => [
                  <tr key={group}><td colSpan={data.vehicles.length + 1} className="bg-slate-50 font-semibold">{group}</td></tr>,
                  ...rows.map((r) => (
                    <tr key={group + r.label} className={r.differs ? 'bg-amber-50/40' : ''}>
                      <td className="text-slate-500">{r.label}</td>
                      {r.values.map((v, i) => (
                        <td key={i}>{v === null ? '—' : r.label.toLowerCase().includes('price') && typeof v === 'number' ? inr(v) : String(v).replace(/_/g, ' ')}</td>
                      ))}
                    </tr>
                  )),
                ])}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
