'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { inr } from '@/lib/format';
import { ErrorNote, Field } from '@/components/ui';
import { VariantPicker, type PickedVariant } from '@/components/variant-picker';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function Valuation() {
  const [variant, setVariant] = useState<PickedVariant | null>(null);
  const [cities, setCities] = useState<Array<{ id: string; name: string }>>([]);
  const [f, setF] = useState({ year: String(new Date().getFullYear() - 4), kmDriven: '45000', ownerCount: '1', cityId: '', condition: 'GOOD' });
  const [r, setR] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api('/geo/cities').then(setCities).catch(() => undefined);
  }, []);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const y = new Date().getFullYear();
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="h1 mb-2">What is my car worth?</h1>
      <p className="muted mb-6">Free instant estimate based on depreciation and similar cars listed on CarMarket.</p>
      <form
        className="card space-y-4 p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!variant) return;
          setErr(null);
          try {
            setR(await api('/pricing/valuation', { method: 'POST', body: { variantId: variant.id, year: Number(f.year), kmDriven: Number(f.kmDriven), ownerCount: Number(f.ownerCount), condition: f.condition, ...(f.cityId ? { cityId: f.cityId } : {}) } }));
          } catch (x) {
            setErr(errorMessage(x));
          }
        }}
      >
        <VariantPicker onChange={(v) => setVariant(v)} />
        <div className="grid gap-3 sm:grid-cols-5">
          <Field label="Year"><select className="input" value={f.year} onChange={set('year')}>{Array.from({ length: 20 }, (_, i) => y - i).map((v) => <option key={v}>{v}</option>)}</select></Field>
          <Field label="KM driven"><input className="input" type="number" min={0} value={f.kmDriven} onChange={set('kmDriven')} /></Field>
          <Field label="Owners"><select className="input" value={f.ownerCount} onChange={set('ownerCount')}>{[1, 2, 3, 4].map((v) => <option key={v}>{v}</option>)}</select></Field>
          <Field label="Condition"><select className="input" value={f.condition} onChange={set('condition')}>{['EXCELLENT', 'GOOD', 'FAIR', 'POOR'].map((v) => <option key={v} value={v}>{v.toLowerCase()}</option>)}</select></Field>
          <Field label="City"><select className="input" value={f.cityId} onChange={set('cityId')}><option value="">Any</option>{cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        </div>
        <button className="btn btn-primary" disabled={!variant}>Get estimate</button>
        <ErrorNote error={err} />
      </form>
      {r && (
        <div className="card mt-4 p-6 text-center">
          <p className="muted">Estimated fair price</p>
          <p className="text-4xl font-bold text-brand-700">{inr(r.fairPaise)}</p>
          <p className="mt-1">Range {inr(r.lowPaise)} – {inr(r.highPaise)}</p>
          <p className="mt-2 text-xs text-amber-700">Estimate · {r.method}</p>
          <p className="muted mt-1 text-xs">{r.disclaimer}</p>
          <Link href="/sell" className="btn btn-primary mt-4">Sell this car on CarMarket</Link>
        </div>
      )}
    </div>
  );
}
