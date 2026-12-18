'use client';

import Link from 'next/link';
import { useApi } from '@/lib/hooks';
import { inr, num } from '@/lib/format';
import { ErrorNote, Loading, Stat } from '@/components/ui';
import { PageHead } from '@/components/admin/kit';

interface Overview {
  totals: { users: number; dealers: number; activeListings: number; leads30: number; revenue30Paise: number };
  queues: Record<'pendingDealers' | 'pendingListings' | 'unassignedLeads' | 'openDisputes' | 'openReports' | 'openTickets' | 'pendingReviews' | 'privacyRequests', number>;
}

const QUEUES: Array<[keyof Overview['queues'], string, string]> = [
  ['pendingDealers', 'Dealers awaiting verification', '/admin/dealers?status=PENDING'],
  ['pendingListings', 'Listings awaiting approval', '/admin/listings?status=PENDING_APPROVAL'],
  ['unassignedLeads', 'Unassigned leads', '/admin/leads?status=NEW'],
  ['openDisputes', 'Open lead disputes', '/admin/disputes'],
  ['pendingReviews', 'Reviews to moderate', '/admin/moderation'],
  ['openReports', 'Reported content', '/admin/moderation?tab=reports'],
  ['openTickets', 'Open support tickets', '/admin/tickets'],
  ['privacyRequests', 'Privacy requests', '/admin/privacy'],
];

export default function AdminOverview() {
  const { data, error, loading } = useApi<Overview>('/admin/overview');
  if (loading && !data) return <Loading />;
  if (!data) return <ErrorNote error={error} />;
  const t = data.totals;
  return (
    <div>
      <PageHead title="Overview" sub="Marketplace health and work waiting for the team" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Users" value={num(t.users)} />
        <Stat label="Dealers" value={num(t.dealers)} />
        <Stat label="Live listings" value={num(t.activeListings)} />
        <Stat label="Leads" value={num(t.leads30)} sub="Last 30 days" />
        <Stat label="Revenue" value={inr(t.revenue30Paise)} sub="Captured, last 30 days" />
      </div>
      <h2 className="mb-3 mt-8 text-lg font-semibold">Work queues</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {QUEUES.map(([k, label, href]) => (
          <Link key={k} href={href} className="card flex items-center justify-between p-4 hover:border-brand-300">
            <span className="text-sm text-slate-600">{label}</span>
            <span className={`text-xl font-bold ${data.queues[k] ? 'text-ink' : 'text-slate-400'}`}>{num(data.queues[k])}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
