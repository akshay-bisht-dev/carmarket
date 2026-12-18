'use client';

import Link from 'next/link';
import { useDealer } from '@/components/dealer-context';
import { useDealerApi } from '@/lib/hooks';
import { date, inr, num, timeLeft } from '@/lib/format';
import { Loading, Notice, Stat, ErrorNote } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function DealerDashboard() {
  const { dealerId } = useDealer();
  const { data, loading, error } = useDealerApi<any>('/dealer/dashboard', dealerId);
  const leads = useDealerApi<any>('/dealer/leads/summary', dealerId);
  const wallet = useDealerApi<any>('/dealer/wallet', dealerId);
  if (loading) return <Loading />;
  if (error) return <ErrorNote error={error} />;
  if (!data) return null;
  const d = data.dealer;
  const sub = data.subscription;
  const sum = (o: Record<string, number>) => Object.values(o ?? {}).reduce((a, b) => a + b, 0);
  return (
    <div className="space-y-6">
      <h1 className="h1">{d.displayName}</h1>
      {d.status === 'PENDING' && <Notice tone="warn">Your dealership is awaiting verification. Upload your GST certificate and PAN under <Link href="/dealer/profile" className="underline">Profile & documents</Link>. You can prepare inventory as drafts; publishing and leads start after verification.</Notice>}
      {d.status === 'REJECTED' && <Notice tone="warn">Verification was rejected: {d.rejectionReason}. Update your documents and contact support.</Notice>}
      {d.status === 'SUSPENDED' && <Notice tone="warn">This dealership is suspended. Listings are hidden and leads are paused.</Notice>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Live listings" value={num(data.listings.ACTIVE ?? 0)} sub={`${data.listings.PENDING_APPROVAL ?? 0} pending approval · ${data.listings.DRAFT ?? 0} drafts`} />
        <Stat label="Open leads" value={num(sum(data.leads) - (data.leads.WON ?? 0) - (data.leads.LOST ?? 0) - (data.leads.CLOSED ?? 0))} sub={`${data.last30Days.leads} new in 30 days`} />
        <Stat label="Lead credits" value={wallet.data ? num(wallet.data.leadCredits) : '—'} sub={wallet.data ? `Wallet ${inr(wallet.data.balancePaise)}` : undefined} />
        <Stat label="Rating" value={d.ratingCount ? `${d.ratingAvg} ★` : '—'} sub={`${d.ratingCount} reviews`} />
      </div>
      {leads.data?.awaitingResponse?.length > 0 && (
        <div className="card p-5">
          <h2 className="h2 mb-2">Leads waiting for your response</h2>
          <p className="muted mb-3">Accept before the deadline, or the lead is reassigned and the credit refunded.</p>
          <ul className="divide-y divide-slate-100">
            {leads.data.awaitingResponse.map((l: any) => (
              <li key={l.id} className="flex justify-between py-2 text-sm">
                <Link href={`/dealer/leads/${l.leadId ?? l.id}`} className="font-medium text-brand-700">{l.lead?.name ?? 'New lead'} — {l.lead?.type?.toLowerCase() ?? ''}</Link>
                <span className="text-amber-700">{timeLeft(l.respondBy)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {leads.data?.followUpsDue > 0 && <Notice>{leads.data.followUpsDue} follow-ups are due. <Link href="/dealer/leads?status=FOLLOW_UP" className="underline">Open leads</Link></Notice>}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="h2 mb-3">Subscription</h2>
          {sub ? (
            <>
              <p className="text-lg font-semibold">{sub.plan.name} <span className="text-sm font-normal text-slate-500">({sub.plan.interval.toLowerCase()})</span></p>
              <p className="muted">Renews {date(sub.currentPeriodEnd)}{sub.autoRenew ? '' : ' — auto-renew off'} · {sub.plan.leadCreditsPerCycle} credits/cycle · up to {sub.plan.maxListings} listings</p>
            </>
          ) : (
            <p className="muted">No active plan. Leads are paused.</p>
          )}
          <Link href="/dealer/billing" className="btn btn-secondary btn-sm mt-3">Manage plan</Link>
        </div>
        <div className="card p-5">
          <h2 className="h2 mb-3">Top listings</h2>
          <table className="table">
            <thead><tr><th>Listing</th><th className="text-right">Views</th><th className="text-right">Leads</th><th className="text-right">Saves</th></tr></thead>
            <tbody>
              {data.topListings.map((l: any) => (
                <tr key={l.id}>
                  <td><Link href={`/dealer/inventory/${l.id}`} className="hover:text-brand-700">{l.title}</Link></td>
                  <td className="text-right">{num(l.viewCount)}</td>
                  <td className="text-right">{l._count.leads}</td>
                  <td className="text-right">{l._count.favourites}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
