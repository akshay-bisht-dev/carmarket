'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useApi } from '@/lib/hooks';
import { dateTime, num } from '@/lib/format';
import { ErrorNote, Loading, Stat } from '@/components/ui';
import { DataTable, FilterSelect, PageHead, qp, usePaged } from '@/components/admin/kit';
import { FlagDetails, ReviewFlag, RiskBadge, SIGNAL_LABEL } from '@/components/admin/risk';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminRisk() {
  const [status, setStatus] = useState(qp('status') || 'OPEN');
  const [signal, setSignal] = useState(qp('signal'));
  const summary = useApi<{ open: number; heldListings: number; bySignal: Array<{ signal: string; count: number }> }>('/admin/risk/summary');
  const { data, error, loading, pager, reload } = usePaged<any>('/admin/risk/flags', { status, signal });
  const refresh = () => { reload(); summary.reload(); };
  const count = (s: string) => summary.data?.bySignal.find((x) => x.signal === s)?.count ?? 0;
  return (
    <div>
      <PageHead title="Fraud review" sub="Signals raised automatically on listings and accounts. Listings at or above the hold score are never auto-approved.">
        <select className="input w-auto" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="OPEN">Open</option><option value="CLEARED">Cleared</option><option value="CONFIRMED">Confirmed</option>
        </select>
        <FilterSelect label="Signals" value={signal} onChange={setSignal} options={Object.keys(SIGNAL_LABEL)} />
      </PageHead>
      {summary.data && (
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Open flags" value={num(summary.data.open)} />
          <Stat label="Listings held for review" value={num(summary.data.heldListings)} sub={<Link className="text-brand-700" href="/admin/listings?status=PENDING_APPROVAL&sort=risk">Open the queue, riskiest first →</Link>} />
          <Stat label="Duplicates" value={num(count('DUPLICATE_REGISTRATION') + count('DUPLICATE_VIN'))} sub="Registration or VIN on another listing" />
          <Stat label="Price anomalies" value={num(count('PRICE_ANOMALY'))} sub="Far below the estimated value" />
        </div>
      )}
      <ErrorNote error={error ?? summary.error} />
      {loading && !data ? <Loading /> : (
        <DataTable
          rows={data?.items}
          empty={status === 'OPEN' ? 'Nothing to review' : 'No flags'}
          cols={[
            ['Signal', (f) => <><strong className="text-sm">{SIGNAL_LABEL[f.signal]}</strong><p className="muted text-xs">+{f.score} points · {dateTime(f.createdAt)}</p></>],
            ['Evidence', (f) => <FlagDetails flag={f} />],
            ['About', (f) => (
              <div className="text-sm">
                {f.listing && <p><Link className="text-brand-700" href={`/admin/listings/${f.listing.id}`}>{f.listing.title}</Link> <RiskBadge score={f.listing.riskScore} /></p>}
                {f.user && <p className="muted text-xs"><Link className="text-brand-700" href={`/admin/users/${f.user.id}`}>{f.user.name}</Link> · {f.user.phone ?? f.user.email}</p>}
              </div>
            )],
            ['', (f) => <ReviewFlag flag={f} onDone={refresh} />, 'text-right'],
          ]}
        />
      )}
      {pager}
    </div>
  );
}
