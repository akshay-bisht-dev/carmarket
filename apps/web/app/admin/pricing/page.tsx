'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { date, inr } from '@/lib/format';
import { Badge, ErrorNote, Loading, Notice } from '@/components/ui';
import { VariantPicker, type PickedVariant } from '@/components/variant-picker';
import { CrudSection, DataTable, PageHead, rupees } from '@/components/admin/kit';
import { opts, SpecForm } from '@/components/admin/spec-form';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminPricing() {
  const [variant, setVariant] = useState<PickedVariant | null>(null);
  const [state, setState] = useState('');
  return (
    <div>
      <PageHead title="Pricing" sub="City-wise ex-showroom prices (verified or estimated) and state road-tax rules used by the on-road calculator" />
      <section className="mb-10">
        <h2 className="mb-3 text-lg font-semibold">City prices</h2>
        <div className="card mb-4 p-4"><VariantPicker onChange={(v) => setVariant(v)} /></div>
        {variant ? <CityPrices key={variant.id} variant={variant} /> : <Notice>Pick a variant to see and publish its city prices.</Notice>}
      </section>
      <div className="mb-3 flex items-center gap-2">
        <input className="input w-40" placeholder="Filter state (e.g. MH)" maxLength={2} value={state} onChange={(e) => setState(e.target.value.toUpperCase())} />
      </div>
      <CrudSection<any>
        key={state.length === 2 ? state : 'all'}
        title="Road tax rules"
        listPath={`/admin/pricing/road-tax${state.length === 2 ? `?stateCode=${state}` : ''}`}
        createPath="/admin/pricing/road-tax"
        updatePath={(r) => `/admin/pricing/road-tax/${r.id}`}
        spec={[
          { name: 'stateCode', label: 'State code', required: true },
          { name: 'fuel', label: 'Fuel (blank = all fuels)', type: 'select', options: opts(['PETROL', 'DIESEL', 'CNG', 'ELECTRIC', 'HYBRID', 'LPG']), nullable: true },
          { name: 'minPrice', label: 'Ex-showroom from (₹)', type: 'number' },
          { name: 'maxPrice', label: 'Ex-showroom up to (₹, blank = no limit)', type: 'number', nullable: true },
          { name: 'ratePercent', label: 'Rate (%)', type: 'number', required: true },
          { name: 'flatFee', label: 'Flat fee (₹)', type: 'number' },
        ]}
        toInitial={(r) => ({ ...r, minPrice: rupees(r.minPricePaise), maxPrice: rupees(r.maxPricePaise), flatFee: rupees(r.flatFeePaise) })}
        cols={[
          ['State', (r) => r.stateCode],
          ['Fuel', (r) => r.fuel ?? 'All'],
          ['Price band', (r) => `${inr(r.minPricePaise)} – ${r.maxPricePaise ? inr(r.maxPricePaise) : 'no limit'}`],
          ['Rate', (r) => `${r.ratePercent}%`, 'text-right'],
          ['Flat fee', (r) => inr(r.flatFeePaise), 'text-right'],
        ]}
      />
    </div>
  );
}

function CityPrices({ variant }: { variant: PickedVariant }) {
  const { data, error, loading, reload } = useApi<any[]>(`/admin/pricing/city-prices?variantId=${variant.id}`);
  const cities = useApi<any[]>('/geo/cities');
  const [saved, setSaved] = useState(false);
  if (loading && !data) return <Loading />;
  return (
    <>
      <ErrorNote error={error} />
      <p className="muted mb-2 text-sm">National reference: {variant.exShowroomPaise ? inr(variant.exShowroomPaise) : '—'}. Publishing a new price closes the previous one for that city; history is kept.</p>
      <DataTable
        rows={data}
        empty="No city prices yet"
        cols={[
          ['City', (p) => p.city?.name],
          ['Ex-showroom', (p) => inr(p.exShowroomPaise), 'text-right'],
          ['Kind', (p) => <Badge value={p.kind} />],
          ['Source', (p) => p.source ?? '—'],
          ['Effective', (p) => `${date(p.effectiveFrom)} → ${p.effectiveTo ? date(p.effectiveTo) : 'current'}`],
        ]}
      />
      <div className="card mt-4 p-4">
        <h3 className="mb-3 font-semibold">Publish a price</h3>
        {saved && <Notice tone="success">Published.</Notice>}
        <SpecForm
          spec={[
            { name: 'cityId', label: 'City', type: 'select', required: true, options: (cities.data ?? []).map((c) => ({ value: c.id, label: c.name })) },
            { name: 'exShowroom', label: 'Ex-showroom (₹)', type: 'number', required: true },
            { name: 'kind', label: 'Kind', type: 'select', required: true, options: [{ value: 'VERIFIED', label: 'Verified (from price list)' }, { value: 'ESTIMATE', label: 'Estimate' }] },
            { name: 'source', label: 'Source' },
            { name: 'effectiveFrom', label: 'Effective from (blank = now)', type: 'date' },
          ]}
          submitLabel="Publish"
          onSubmit={async (b) => {
            setSaved(false);
            await api('/admin/pricing/city-prices', { method: 'POST', body: { ...b, variantId: variant.id } });
            setSaved(true);
            reload();
          }}
        />
      </div>
    </>
  );
}
