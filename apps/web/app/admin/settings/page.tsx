'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { ErrorNote, Loading } from '@/components/ui';
import { PageHead } from '@/components/admin/kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
const META: Record<string, { label: string; help?: string; options?: string[] }> = {
  'compare.maxVehicles': { label: 'Vehicles in a comparison' },
  'leads.responseDeadlineMinutes': { label: 'Dealer response deadline (minutes)', help: 'Unaccepted leads are reassigned after this' },
  'leads.maxAssignmentAttempts': { label: 'Max automatic reassignments' },
  'leads.creditsPerLead': { label: 'Lead credits charged per lead' },
  'leads.assignmentStrategy': { label: 'Lead routing strategy', options: ['SCORE', 'ROUND_ROBIN'], help: 'SCORE favours responsive dealers; ROUND_ROBIN spreads leads evenly' },
  'leads.radiusKm': { label: 'Dealer search radius (km)' },
  'inventory.newApprovalPolicy': { label: 'Dealer inventory approval', options: ['AUTO', 'MANUAL', 'TRUSTED_AUTO'], help: 'TRUSTED_AUTO publishes instantly for dealers with enough approved listings. Used cars from individuals always need approval.' },
  'inventory.trustedDealerMinApproved': { label: 'Approved listings needed to be "trusted"' },
  'listings.expiryDays': { label: 'Listing expiry (days)' },
  'listings.maxPhotos': { label: 'Max photos per listing' },
  'payments.gstRatePercent': { label: 'GST rate (%)' },
  'reviews.autoPublish': { label: 'Publish reviews without moderation' },
  'featured.pricePerDayPaise': { label: 'Featured listing price per day (paise)' },
  'referrals.rewardCredits': { label: 'Referral reward (lead credits)' },
  'fraud.holdScore': { label: 'Fraud hold score (0–100)', help: 'Listings scoring this or more always wait for manual review' },
  'fraud.priceAnomalyRatio': { label: 'Price anomaly threshold', help: 'Flag used cars priced below this fraction of the estimated value (0.6 = 60%)' },
  'fraud.newAccountHours': { label: 'New-account window (hours)' },
  'fraud.maxListingsPerDay': { label: 'Listings per seller per day before flagging' },
  'fraud.maxEnquiriesPerHour': { label: 'Enquiries per customer per hour before flagging' },
  'marketplace.supportPhone': { label: 'Support phone' },
  'marketplace.supportEmail': { label: 'Support email' },
};

export default function AdminSettings() {
  const { data, error, loading, reload } = useApi<any[]>('/admin/settings');
  if (loading && !data) return <Loading />;
  return (
    <div>
      <PageHead title="Marketplace settings" sub="Changes apply immediately and are recorded in the audit log" />
      <ErrorNote error={error} />
      <div className="card divide-y divide-slate-100">
        {data?.map((s) => <Row key={s.key} s={s} onDone={reload} />)}
      </div>
    </div>
  );
}

function Row({ s, onDone }: { s: any; onDone: () => void }) {
  const m = META[s.key] ?? { label: s.key };
  const [v, setV] = useState<any>(s.value);
  const { busy, error, run } = useAction();
  const kind = typeof s.default;
  const dirty = v !== s.value;
  let input;
  if (kind === 'boolean') input = <input type="checkbox" checked={v} onChange={(e) => setV(e.target.checked)} />;
  else if (m.options) input = <select className="input w-48" value={v} onChange={(e) => setV(e.target.value)}>{m.options.map((o) => <option key={o}>{o}</option>)}</select>;
  else if (kind === 'number') input = <input className="input w-32" type="number" step="any" value={v} onChange={(e) => setV(e.target.value === '' ? '' : Number(e.target.value))} />;
  else input = <input className="input w-64" value={v} onChange={(e) => setV(e.target.value)} />;
  return (
    <form className="flex flex-wrap items-center gap-3 p-4" onSubmit={async (e) => {
      e.preventDefault();
      const ok = await run(() => api(`/admin/settings/${encodeURIComponent(s.key)}`, { method: 'PUT', body: { value: v } }));
      if (ok !== undefined) onDone();
    }}>
      <div className="min-w-64 flex-1">
        <p className="text-sm font-medium">{m.label} {s.overridden && <span className="ml-1 rounded bg-brand-50 px-1.5 text-xs text-brand-700">changed</span>}</p>
        <p className="muted text-xs"><span className="font-mono">{s.key}</span> · default {JSON.stringify(s.default)}{m.help ? ` · ${m.help}` : ''}</p>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
      {input}
      <button className="btn btn-secondary" disabled={!dirty || busy || v === ''}>Save</button>
    </form>
  );
}
