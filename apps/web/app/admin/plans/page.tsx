'use client';

import { inr, num } from '@/lib/format';
import { CrudSection, PageHead, rupees } from '@/components/admin/kit';
import { opts } from '@/components/admin/spec-form';

/* eslint-disable @typescript-eslint/no-explicit-any */
const active = (b: boolean) => (b ? 'Active' : <span className="muted">Retired</span>);

export default function AdminPlans() {
  return (
    <div>
      <PageHead title="Plans & credit packs" sub="Prices are in rupees and exclude GST. Existing subscriptions keep their terms until renewal." />
      <CrudSection<any>
        title="Subscription plans"
        listPath="/admin/plans"
        createPath="/admin/plans"
        updatePath={(p) => `/admin/plans/${p.id}`}
        spec={[
          { name: 'code', label: 'Code (e.g. GROWTH_Y)', required: true },
          { name: 'name', label: 'Name', required: true },
          { name: 'tier', label: 'Tier (0 = free)', type: 'number', required: true },
          { name: 'interval', label: 'Billing interval', type: 'select', options: opts(['MONTHLY', 'QUARTERLY', 'YEARLY']), required: true },
          { name: 'price', label: 'Price (₹, excl. GST)', type: 'number', required: true },
          { name: 'leadCreditsPerCycle', label: 'Lead credits per cycle', type: 'number', required: true },
          { name: 'maxListings', label: 'Max live listings', type: 'number', required: true },
          { name: 'maxStaff', label: 'Max staff', type: 'number', required: true },
          { name: 'featuredSlots', label: 'Featured slots', type: 'number' },
          { name: 'isActive', label: 'Available for purchase', type: 'checkbox' },
          { name: 'features', label: 'Feature bullets', type: 'list' },
        ]}
        toInitial={(p) => ({ ...p, price: rupees(p.pricePaise) })}
        cols={[
          ['Plan', (p) => <><strong>{p.name}</strong> <span className="muted font-mono text-xs">{p.code}</span></>],
          ['Interval', (p) => p.interval.toLowerCase()],
          ['Price', (p) => inr(p.pricePaise), 'text-right'],
          ['Credits', (p) => num(p.leadCreditsPerCycle), 'text-right'],
          ['Listings / staff', (p) => `${p.maxListings} / ${p.maxStaff}`, 'text-right'],
          ['Featured', (p) => p.featuredSlots, 'text-right'],
          ['Subscribers', (p) => num(p._count?.subscriptions ?? 0), 'text-right'],
          ['Status', (p) => active(p.isActive)],
        ]}
      />
      <CrudSection<any>
        title="Lead credit packs"
        listPath="/admin/credit-packs"
        createPath="/admin/credit-packs"
        updatePath={(p) => `/admin/credit-packs/${p.id}`}
        createSpec={[
          { name: 'name', label: 'Name', required: true },
          { name: 'credits', label: 'Credits', type: 'number', required: true },
          { name: 'price', label: 'Price (₹, excl. GST)', type: 'number', required: true },
          { name: 'isActive', label: 'Available', type: 'checkbox' },
        ]}
        spec={[
          { name: 'name', label: 'Name', required: true },
          { name: 'price', label: 'Price (₹, excl. GST)', type: 'number', required: true },
          { name: 'isActive', label: 'Available', type: 'checkbox' },
        ]}
        toInitial={(p) => ({ ...p, price: rupees(p.pricePaise) })}
        cols={[
          ['Pack', (p) => <strong>{p.name}</strong>],
          ['Credits', (p) => num(p.credits), 'text-right'],
          ['Price', (p) => inr(p.pricePaise), 'text-right'],
          ['Per credit', (p) => inr(Math.round(p.pricePaise / p.credits)), 'text-right'],
          ['Status', (p) => active(p.isActive)],
        ]}
      />
    </div>
  );
}
