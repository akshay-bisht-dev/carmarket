'use client';

import Link from 'next/link';
import { useApi } from '@/lib/hooks';
import { date } from '@/lib/format';
import { Badge, Empty, Loading } from '@/components/ui';
import { Stars } from '@/components/model-tools';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function MyReviews() {
  const { data, loading } = useApi<any[]>('/reviews/mine');
  return (
    <div>
      <h1 className="h1 mb-2">My reviews</h1>
      <p className="muted mb-4">You can keep one review per car model. Writing again from the model page updates it.</p>
      {loading && <Loading />}
      {data?.length === 0 && <Empty title="No reviews yet" />}
      <ul className="space-y-3">
        {data?.map((r) => (
          <li key={r.id} className="card p-4">
            <div className="flex items-start justify-between">
              <Link href={`/models/${r.model.brand.slug}/${r.model.slug}`} className="font-semibold hover:text-brand-700">{r.model.brand.name} {r.model.name}</Link>
              <Badge value={r.status} />
            </div>
            <Stars n={r.rating} />
            <p className="font-medium">{r.title}</p>
            <p className="text-sm text-slate-700">{r.body}</p>
            <p className="text-xs text-slate-500">{date(r.updatedAt)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
