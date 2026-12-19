'use client';

import { use } from 'react';
import Link from 'next/link';
import { useApi } from '@/lib/hooks';
import { date, dateTime, inr, km, ownerLabel, titleCase } from '@/lib/format';
import { Badge, ErrorNote, Loading } from '@/components/ui';
import { ActButton, DataTable, DocLink, PageHead, ReasonButton } from '@/components/admin/kit';
import { FlagDetails, ReviewFlag, RiskBadge, SIGNAL_LABEL } from '@/components/admin/risk';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminListing({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: l, error, loading, reload } = useApi<any>(`/admin/listings/${id}`);
  if (loading && !l) return <Loading />;
  if (!l) return <ErrorNote error={error} />;
  const base = `/admin/listings/${id}`;
  const v = l.variant;
  return (
    <div>
      <p className="mb-2 text-sm"><Link href="/admin/listings" className="text-brand-700">← Listings</Link></p>
      <PageHead title={l.title} sub={<>{v?.generation?.model?.brand?.name} {v?.generation?.model?.name} {v?.name} · {l.city?.name} {l.pincode}</>}>
        <Badge value={l.status} />
        {l.status === 'PENDING_APPROVAL' && <ActButton className="btn btn-primary" label="Approve & publish" path={`${base}/approve`} onDone={reload} />}
        {l.status === 'PENDING_APPROVAL' && <ReasonButton label="Reject" path={`${base}/reject`} hint="The seller sees this reason and can edit and resubmit." onDone={reload} />}
        {l.status === 'ACTIVE' && <ReasonButton label="Deactivate" className="btn btn-danger" path={`${base}/deactivate`} onDone={reload} />}
        {l.status === 'ACTIVE' && <Link className="btn btn-ghost" href={`/cars/${l.slug}`}>View public page</Link>}
      </PageHead>
      {l.rejectionReason && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Last decision note: {l.rejectionReason}</p>}
      {l.riskFlags?.length > 0 && (
        <section className="card mb-4 p-4" aria-label="Fraud signals">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">Fraud signals</h2>
            <RiskBadge score={l.riskScore} hold={l.riskHoldScore} />
            {l.riskScore >= l.riskHoldScore && <span className="text-xs text-red-800">At or above the hold score ({l.riskHoldScore}): not auto-approved</span>}
          </div>
          <ul className="divide-y divide-slate-100">
            {l.riskFlags.map((f: any) => (
              <li key={f.id} className="flex flex-wrap items-start justify-between gap-3 py-2">
                <div>
                  <p className="text-sm font-medium">{SIGNAL_LABEL[f.signal]} <span className="muted text-xs">+{f.score}</span></p>
                  <FlagDetails flag={f} />
                </div>
                <ReviewFlag flag={f} onDone={reload} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {l.possibleDuplicates?.length > 0 && (
        <div className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <strong>Possible duplicates</strong> (same registration number or VIN on another live or pending listing):
          <ul className="mt-1 list-disc pl-5">{l.possibleDuplicates.map((x: any) => <li key={x.id}><Link className="underline" href={`/admin/listings/${x.id}`}>{x.title}</Link> — {x.status}</li>)}</ul>
        </div>
      )}

      <div className="mb-6 flex gap-2 overflow-x-auto">
        {l.photos?.map((p: any) => <img key={p.id} src={p.url} alt={p.caption ?? ''} className="h-32 w-48 flex-none rounded-lg object-cover" />)}
        {!l.photos?.length && <p className="muted">No photos</p>}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-4 text-sm">
          <h2 className="mb-2 font-semibold">Vehicle</h2>
          <dl className="grid grid-cols-[9rem_1fr] gap-y-1">
            <dt className="muted">Price</dt><dd>{inr(l.pricePaise)} <Badge value={l.priceKind} />{l.negotiable && ' · negotiable'}</dd>
            <dt className="muted">Year / km</dt><dd>{l.year} · {km(l.kmDriven)}</dd>
            <dt className="muted">Owners</dt><dd>{ownerLabel(l.ownerCount)}</dd>
            <dt className="muted">Fuel / gearbox</dt><dd>{titleCase(l.fuel)} · {l.transmission}</dd>
            <dt className="muted">Colour</dt><dd>{l.color ?? '—'}</dd>
            <dt className="muted">Registration</dt><dd className="font-mono">{l.registrationNumber ?? '—'} ({l.registrationState ?? '—'})</dd>
            <dt className="muted">VIN</dt><dd className="font-mono">{l.vin ?? '—'}</dd>
            <dt className="muted">Insurance till</dt><dd>{date(l.insuranceValidTill)}</dd>
            <dt className="muted">Views</dt><dd>{l.viewCount}</dd>
          </dl>
          <p className="mt-3 whitespace-pre-line">{l.description}</p>
        </section>
        <section className="card p-4 text-sm">
          <h2 className="mb-2 font-semibold">Seller</h2>
          {l.dealer ? (
            <p><Link className="text-brand-700" href={`/admin/dealers/${l.dealer.id}`}>{l.dealer.displayName}</Link> <Badge value={l.dealer.status} /></p>
          ) : l.seller ? (
            <dl className="grid grid-cols-[9rem_1fr] gap-y-1">
              <dt className="muted">Name</dt><dd><Link className="text-brand-700" href={`/admin/users/${l.seller.id}`}>{l.seller.name}</Link></dd>
              <dt className="muted">Phone</dt><dd>{l.seller.phone ?? '—'} {l.seller.phoneVerifiedAt ? '✓ verified' : '(unverified)'}</dd>
              <dt className="muted">Email</dt><dd>{l.seller.email ?? '—'}</dd>
              <dt className="muted">Member since</dt><dd>{date(l.seller.createdAt)}</dd>
            </dl>
          ) : <p className="muted">Unknown</p>}
          <h3 className="mb-1 mt-4 font-semibold">Ownership documents</h3>
          {l.documents?.length ? (
            <ul className="space-y-1">{l.documents.map((d: any) => <li key={d.id}>{titleCase(d.type)} — <DocLink id={d.id} label={d.originalName} /> <Badge value={d.status} /></li>)}</ul>
          ) : <p className="muted">None submitted</p>}
        </section>
      </div>

      <h2 className="mb-2 mt-8 text-lg font-semibold">Status history</h2>
      <DataTable rows={l.statusHistory} cols={[['When', (h: any) => dateTime(h.createdAt)], ['From', (h: any) => h.fromStatus ?? '—'], ['To', (h: any) => h.toStatus], ['Note', (h: any) => h.note ?? '—']]} />
      <h2 className="mb-2 mt-8 text-lg font-semibold">Price history</h2>
      <DataTable rows={l.priceHistory} cols={[['When', (h: any) => dateTime(h.createdAt)], ['Price', (h: any) => inr(h.pricePaise)], ['Kind', (h: any) => <Badge value={h.priceKind} />]]} />
    </div>
  );
}
