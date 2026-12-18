'use client';

import { useMemo, useState } from 'react';
import { useApi } from '@/lib/hooks';
import { inr, num, titleCase } from '@/lib/format';
import { ErrorNote, Loading, Stat } from '@/components/ui';
import { PageHead } from '@/components/admin/kit';
import { BarList, ColumnChart, type Datum } from '@/components/admin/charts';

interface Summary {
  range: { from: string; to: string };
  signups: Array<{ day: string; count: number }>;
  listingsPublished: Array<{ day: string; count: number }>;
  leads: Array<{ day: string; count: number }>;
  revenue: Array<{ day: string; amountPaise: number }>;
  leadsByStatus: Array<{ status: string; count: number }>;
  leadsByType: Array<{ type: string; count: number }>;
  topModels: Array<{ name: string; brand: string; leads: number }>;
  searches: number;
  funnel: { listingViews: number; enquiryStarts: number; leads: number; won: number };
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const PRESETS: Array<[string, number]> = [['7 days', 7], ['30 days', 30], ['90 days', 90]];

/** Expand sparse daily rows into one point per day so gaps read as zero. */
function daily(rows: Array<{ day: string; v: number }>, from: string, to: string): Datum[] {
  const map = new Map(rows.map((r) => [r.day.slice(0, 10), r.v]));
  const out: Datum[] = [];
  for (let d = new Date(from + 'T00:00:00Z'); iso(d) <= to; d = new Date(d.getTime() + 86400_000)) {
    const k = iso(d);
    out.push({ label: new Date(k).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }), value: map.get(k) ?? 0 });
  }
  return out;
}

export default function Reports() {
  const today = iso(new Date());
  const [from, setFrom] = useState(iso(new Date(Date.now() - 29 * 86400_000)));
  const [to, setTo] = useState(today);
  const { data, error, loading } = useApi<Summary>(`/admin/reports/summary?from=${from}&to=${to}T23:59:59Z`);
  const series = useMemo(() => {
    if (!data) return null;
    const c = (rows: Array<{ day: string; count: number }>) => daily(rows.map((r) => ({ day: r.day, v: r.count })), from, to);
    return {
      signups: c(data.signups),
      listings: c(data.listingsPublished),
      leads: c(data.leads),
      revenue: daily(data.revenue.map((r) => ({ day: r.day, v: r.amountPaise })), from, to),
    };
  }, [data, from, to]);
  const f = data?.funnel;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}% of previous step` : '—');
  return (
    <div>
      <PageHead title="Reports" sub="Marketplace activity for the selected period" />
      {/* Filter row: date range first, then exports */}
      <div className="mb-6 flex flex-wrap items-end gap-2">
        <div className="flex rounded-lg border border-slate-200 p-0.5">
          {PRESETS.map(([l, n]) => {
            const f0 = iso(new Date(Date.now() - (n - 1) * 86400_000));
            const on = from === f0 && to === today;
            return <button key={l} className={`rounded-md px-3 py-1.5 text-sm ${on ? 'bg-brand-50 font-semibold text-brand-700' : 'text-slate-600'}`} onClick={() => { setFrom(f0); setTo(today); }}>{l}</button>;
          })}
        </div>
        <label className="text-xs text-slate-500">From<input type="date" className="input mt-0.5" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} /></label>
        <label className="text-xs text-slate-500">To<input type="date" className="input mt-0.5" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
        <span className="ml-auto flex gap-2 text-sm">
          Export CSV:
          {['leads', 'payments', 'listings'].map((t) => <a key={t} className="text-brand-700 underline" href={`/api/v1/admin/reports/export?type=${t}&from=${from}&to=${to}T23:59:59Z`}>{t}</a>)}
        </span>
      </div>
      <ErrorNote error={error} />
      {loading && !data && <Loading />}
      {data && series && f && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Stat label="Listing views" value={num(f.listingViews)} />
            <Stat label="Enquiry starts" value={num(f.enquiryStarts)} sub={pct(f.enquiryStarts, f.listingViews)} />
            <Stat label="Leads" value={num(f.leads)} />
            <Stat label="Won" value={num(f.won)} sub={pct(f.won, f.leads)} />
            <Stat label="Searches" value={num(data.searches)} />
          </div>
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            <ColumnChart title="Leads per day" data={series.leads} format={num} />
            <ColumnChart title="Revenue per day" data={series.revenue} format={(n) => inr(n)} />
            <ColumnChart title="Listings published per day" data={series.listings} format={num} />
            <ColumnChart title="Sign-ups per day" data={series.signups} format={num} />
            <BarList title="Leads by status" data={data.leadsByStatus.map((r) => ({ label: titleCase(r.status), value: r.count })).sort((a, b) => b.value - a.value)} format={num} />
            <BarList title="Leads by type" data={data.leadsByType.map((r) => ({ label: titleCase(r.type), value: r.count })).sort((a, b) => b.value - a.value)} format={num} />
            <BarList title="Top models by leads" data={data.topModels.map((r) => ({ label: `${r.brand} ${r.name}`, value: r.leads }))} format={num} />
          </div>
        </>
      )}
    </div>
  );
}
