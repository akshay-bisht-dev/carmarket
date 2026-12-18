'use client';

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { Field } from './ui';

interface ModelRow { id: string; name: string; slug: string; brand: { id: string; name: string; slug: string } }
export interface PickedVariant { id: string; name: string; exShowroomPaise: number; fuel: string; transmission: string }

export function VariantPicker({ onChange, all = false }: { onChange: (v: PickedVariant | null, variants: PickedVariant[]) => void; all?: boolean }) {
  const [models, setModels] = useState<ModelRow[]>([]);
  const [brandId, setBrandId] = useState('');
  const [modelId, setModelId] = useState('');
  const [variants, setVariants] = useState<PickedVariant[]>([]);
  const [variantId, setVariantId] = useState('');
  useEffect(() => {
    api<{ items: ModelRow[] }>('/catalog/models').then((r) => setModels(r.items)).catch(() => undefined);
  }, []);
  const brands = useMemo(() => [...new Map(models.map((m) => [m.brand.id, m.brand])).values()], [models]);
  useEffect(() => {
    const m = models.find((x) => x.id === modelId);
    setVariantId('');
    if (!m) return setVariants([]);
    api<{ generations: Array<{ variants: PickedVariant[] }> }>(`/catalog/models/${m.brand.slug}/${m.slug}`).then((d) => setVariants(d.generations.flatMap((g) => g.variants)));
  }, [modelId, models]);
  useEffect(() => {
    onChange(variants.find((v) => v.id === variantId) ?? null, variants);
  }, [variantId, variants]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`grid gap-3 ${all ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
      <Field label="Brand">
        <select className="input" value={brandId} onChange={(e) => { setBrandId(e.target.value); setModelId(''); }} required>
          <option value="">Select</option>
          {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </Field>
      <Field label="Model">
        <select className="input" value={modelId} onChange={(e) => setModelId(e.target.value)} required disabled={!brandId}>
          <option value="">Select</option>
          {models.filter((m) => m.brand.id === brandId).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </Field>
      {!all && (
        <Field label="Variant">
          <select className="input" value={variantId} onChange={(e) => setVariantId(e.target.value)} required disabled={!variants.length}>
            <option value="">Select</option>
            {variants.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
        </Field>
      )}
    </div>
  );
}
