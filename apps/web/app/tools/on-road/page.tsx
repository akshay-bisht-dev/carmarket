'use client';

import { useState } from 'react';
import { VariantPicker, type PickedVariant } from '@/components/variant-picker';
import { OnRoadCalculator } from '@/components/model-tools';

export default function OnRoad() {
  const [variants, setVariants] = useState<PickedVariant[]>([]);
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="h1 mb-2">On-road price calculator</h1>
      <p className="muted mb-6">Verified components are from dealer price lists and state rules; estimates are marked.</p>
      <div className="card space-y-4 p-5">
        <VariantPicker all onChange={(_, all) => setVariants(all)} />
        {variants.length > 0 && <OnRoadCalculator key={variants[0].id} variants={variants} />}
      </div>
    </div>
  );
}
