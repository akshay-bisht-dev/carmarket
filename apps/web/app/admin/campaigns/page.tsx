'use client';

import { useApi } from '@/lib/hooks';
import { date, inr, num } from '@/lib/format';
import { Badge } from '@/components/ui';
import { CrudSection, PageHead, rupees } from '@/components/admin/kit';
import { opts } from '@/components/admin/spec-form';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminCampaigns() {
  const dealers = useApi<any>('/admin/dealers?status=VERIFIED&pageSize=100');
  const brands = useApi<any[]>('/admin/catalog/brands');
  const cities = useApi<any[]>('/geo/cities?popular=true');
  return (
    <div>
      <PageHead title="Advertising campaigns" sub="Sponsored placements on the home page, search results and model pages" />
      <CrudSection<any>
        title="Campaigns"
        listPath="/admin/campaigns"
        createPath="/admin/campaigns"
        updatePath={(c) => `/admin/campaigns/${c.id}`}
        spec={[
          { name: 'name', label: 'Name', required: true },
          { name: 'placement', label: 'Placement', type: 'select', required: true, options: opts(['HOME_BANNER', 'SEARCH_TOP', 'MODEL_PAGE']) },
          { name: 'dealerId', label: 'Dealer (advertiser)', type: 'select', options: (dealers.data?.items ?? []).map((d: any) => ({ value: d.id, label: d.displayName })) },
          { name: 'brandId', label: 'Brand (advertiser)', type: 'select', options: (brands.data ?? []).map((b) => ({ value: b.id, label: b.name })) },
          { name: 'imageUrl', label: 'Creative image URL', required: true, wide: true },
          { name: 'targetUrl', label: 'Click-through URL', required: true, wide: true },
          { name: 'budget', label: 'Budget (₹)', type: 'number' },
          { name: 'status', label: 'Status', type: 'select', required: true, options: opts(['DRAFT', 'ACTIVE', 'PAUSED', 'ENDED']) },
          { name: 'startsAt', label: 'Starts', type: 'date', required: true },
          { name: 'endsAt', label: 'Ends', type: 'date', required: true },
          { name: 'cityIds', label: 'Target cities (none = all)', type: 'multiselect', options: (cities.data ?? []).map((c) => ({ value: c.id, label: c.name })) },
        ]}
        toInitial={(c) => ({ ...c, budget: rupees(c.budgetPaise), dealerId: c.dealerId ?? '', brandId: c.brandId ?? '' })}
        cols={[
          ['Campaign', (c) => <><strong>{c.name}</strong><p className="muted text-xs">{c.dealer?.displayName ?? c.brand?.name ?? 'House ad'}</p></>],
          ['Placement', (c) => c.placement.replace(/_/g, ' ').toLowerCase()],
          ['Dates', (c) => `${date(c.startsAt)} – ${date(c.endsAt)}`],
          ['Budget', (c) => inr(c.budgetPaise), 'text-right'],
          ['Impr.', (c) => num(c.impressions), 'text-right'],
          ['Clicks', (c) => num(c.clicks), 'text-right'],
          ['CTR', (c) => (c.impressions ? `${((c.clicks / c.impressions) * 100).toFixed(1)}%` : '—'), 'text-right'],
          ['Status', (c) => <Badge value={c.status} />],
        ]}
      />
    </div>
  );
}
