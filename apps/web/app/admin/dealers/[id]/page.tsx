'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { date, dateTime, inr, num, titleCase } from '@/lib/format';
import { Badge, ErrorNote, Loading, Modal, Stat } from '@/components/ui';
import { ActButton, DataTable, DocLink, PageHead, ReasonButton } from '@/components/admin/kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminDealer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: d, error, loading, reload } = useApi<any>(`/admin/dealers/${id}`);
  if (loading && !d) return <Loading />;
  if (!d) return <ErrorNote error={error} />;
  const base = `/admin/dealers/${id}`;
  return (
    <div>
      <p className="mb-2 text-sm"><Link href="/admin/dealers" className="text-brand-700">← Dealers</Link></p>
      <PageHead title={d.displayName} sub={<>{d.legalName} · GSTIN <span className="font-mono">{d.gstin ?? '—'}</span> · PAN <span className="font-mono">{d.pan ?? '—'}</span></>}>
        <Badge value={d.status} />
        {(d.status === 'PENDING' || d.status === 'REJECTED') && <ActButton className="btn btn-primary" label="Verify dealer" path={`${base}/verify`} confirmText="Verify this dealership? It will be able to publish listings and receive leads." onDone={reload} />}
        {d.status === 'PENDING' && <ReasonButton label="Reject" path={`${base}/reject`} onDone={reload} />}
        {d.status === 'VERIFIED' && <ReasonButton label="Suspend" className="btn btn-danger" path={`${base}/suspend`} hint="Suspended dealers' listings are hidden and they stop receiving leads." onDone={reload} />}
        {d.status === 'SUSPENDED' && <ActButton label="Reinstate" path={`${base}/reinstate`} onDone={reload} />}
        <WalletAdjust id={id} onDone={reload} />
      </PageHead>
      {d.rejectionReason && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Last decision note: {d.rejectionReason}</p>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Wallet" value={inr(d.wallet?.balancePaise ?? 0)} />
        <Stat label="Lead credits" value={num(d.wallet?.leadCredits ?? 0)} />
        <Stat label="Performance score" value={num(d.performance?.score)} sub="0–100, drives lead routing" />
        <Stat label="Leads accepted" value={`${num(d.performance?.leadsAccepted ?? 0)} / ${num(d.performance?.leadsAssigned ?? 0)}`} sub={`${num(d.performance?.leadsExpired ?? 0)} expired`} />
        <Stat label="Avg response" value={d.performance?.avgResponseSeconds ? `${Math.round(d.performance.avgResponseSeconds / 60)} min` : '—'} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card p-4 text-sm">
          <h2 className="mb-2 font-semibold">Contact</h2>
          <dl className="grid grid-cols-[8rem_1fr] gap-y-1">
            <dt className="muted">Email</dt><dd>{d.email ?? '—'}</dd>
            <dt className="muted">Phone</dt><dd>{d.phone ?? '—'}</dd>
            <dt className="muted">WhatsApp</dt><dd>{d.whatsapp ?? '—'}</dd>
            <dt className="muted">Website</dt><dd>{d.website ?? '—'}</dd>
            <dt className="muted">Brands</dt><dd>{d.brandsSold?.join(', ') || '—'}</dd>
            <dt className="muted">Public page</dt><dd><Link className="text-brand-700" href={`/dealers/${d.slug}`}>/dealers/{d.slug}</Link></dd>
            <dt className="muted">Verified</dt><dd>{d.verifiedAt ? dateTime(d.verifiedAt) : '—'}</dd>
          </dl>
        </section>
        <section className="card p-4 text-sm">
          <h2 className="mb-2 font-semibold">Subscriptions</h2>
          {d.subscriptions?.length ? (
            <ul className="space-y-1">
              {d.subscriptions.map((s: any) => (
                <li key={s.id} className="flex justify-between gap-2"><span>{s.plan?.name} ({titleCase(s.plan?.interval ?? '')})</span><span><Badge value={s.status} /> until {date(s.currentPeriodEnd)}</span></li>
              ))}
            </ul>
          ) : <p className="muted">None</p>}
        </section>
      </div>

      <h2 className="mb-2 mt-8 text-lg font-semibold">Verification documents</h2>
      <DataTable
        rows={d.documents}
        empty="No documents uploaded"
        cols={[
          ['Type', (x: any) => titleCase(x.type)],
          ['File', (x: any) => <DocLink id={x.id} label={x.originalName} />],
          ['Uploaded', (x: any) => date(x.createdAt)],
          ['Status', (x: any) => <><Badge value={x.status} />{x.reviewNote && <span className="muted ml-2 text-xs">{x.reviewNote}</span>}</>],
          ['', (x: any) => <DocReview id={x.id} status={x.status} onDone={reload} />, 'text-right'],
        ]}
      />

      <h2 className="mb-2 mt-8 text-lg font-semibold">Branches</h2>
      <DataTable rows={d.branches} cols={[['Name', (b: any) => b.name], ['Address', (b: any) => `${b.address}${b.pincode ? `, ${b.pincode}` : ''}`], ['Phone', (b: any) => b.phone ?? '—']]} />

      <h2 className="mb-2 mt-8 text-lg font-semibold">Team</h2>
      <DataTable
        rows={d.members}
        cols={[
          ['Name', (m: any) => <Link className="text-brand-700" href={`/admin/users/${m.user.id}`}>{m.user.name}</Link>],
          ['Email', (m: any) => m.user.email ?? '—'],
          ['Role', (m: any) => titleCase(m.role)],
          ['Active', (m: any) => (m.isActive ? 'Yes' : 'No')],
        ]}
      />
      <p className="mt-6 text-sm"><Link className="text-brand-700" href={`/admin/audit?entityType=Dealer&entityId=${id}`}>View audit history →</Link></p>
    </div>
  );
}

function DocReview({ id, status, onDone }: { id: string; status: string; onDone: () => void }) {
  const { busy, error, run } = useAction();
  if (status !== 'PENDING') return null;
  const review = (s: 'APPROVED' | 'REJECTED') => async () => {
    const note = s === 'REJECTED' ? window.prompt('Why is this document rejected?') : undefined;
    if (s === 'REJECTED' && !note) return;
    const ok = await run(() => api(`/admin/documents/${id}/review`, { method: 'POST', body: { status: s, ...(note ? { note } : {}) } }));
    if (ok !== undefined) onDone();
  };
  return (
    <span className="inline-flex gap-2">
      <button className="btn btn-secondary" disabled={busy} onClick={review('APPROVED')}>Approve</button>
      <button className="btn btn-ghost" disabled={busy} onClick={review('REJECTED')}>Reject</button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </span>
  );
}

function WalletAdjust({ id, onDone }: { id: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [currency, setCurrency] = useState<'INR' | 'CREDIT'>('CREDIT');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const { busy, error, run } = useAction();
  return (
    <>
      <button className="btn btn-ghost" onClick={() => setOpen(true)}>Adjust wallet</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Manual wallet adjustment">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run(() => api(`/admin/dealers/${id}/wallet-adjust`, { method: 'POST', body: { currency, amount: Math.trunc(Number(amount)), reason } }));
            if (ok !== undefined) { setOpen(false); setAmount(''); setReason(''); onDone(); }
          }}
        >
          <p className="muted text-sm">Creates an immutable ledger entry. Use a negative amount to debit.</p>
          <select className="input" value={currency} onChange={(e) => setCurrency(e.target.value as 'INR' | 'CREDIT')}>
            <option value="CREDIT">Lead credits</option>
            <option value="INR">Wallet (₹)</option>
          </select>
          <input className="input" type="number" step={1} required placeholder={currency === 'INR' ? 'Amount in rupees, e.g. 500 or -500' : 'Credits, e.g. 5 or -5'} value={amount} onChange={(e) => setAmount(e.target.value)} />
          <textarea className="input" rows={3} minLength={5} required placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <ErrorNote error={error} />
          <button className="btn btn-primary" disabled={busy || !Number(amount)}>Apply</button>
        </form>
      </Modal>
    </>
  );
}
