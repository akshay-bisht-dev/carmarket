'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { useApp } from '@/components/providers';
import { dateTime, inr, titleCase } from '@/lib/format';
import { Badge, ErrorNote, Loading, Modal } from '@/components/ui';
import { DataTable, FilterSelect, PageHead, usePaged } from '@/components/admin/kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminPayments() {
  const { can } = useApp();
  const [status, setStatus] = useState('');
  const { data, error, loading, pager, reload } = usePaged<any>('/admin/payments', { status });
  return (
    <div>
      <PageHead title="Payments" sub="Dealer subscription, credit and wallet payments with GST invoices">
        <FilterSelect label="Statuses" value={status} onChange={setStatus} options={['CREATED', 'CAPTURED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED']} />
      </PageHead>
      <ErrorNote error={error} />
      {loading && !data ? <Loading /> : (
        <DataTable
          rows={data?.items}
          empty="No payments yet"
          cols={[
            ['Date', (p) => dateTime(p.capturedAt ?? p.createdAt)],
            ['Dealer', (p) => <Link className="text-brand-700" href={`/admin/dealers/${p.dealerId}`}>{p.dealer?.displayName}</Link>],
            ['Purpose', (p) => titleCase(p.purpose)],
            ['Provider', (p) => <span className="text-xs">{p.provider} · <span className="font-mono">{p.providerPaymentId ?? p.providerOrderId}</span></span>],
            ['Total (incl. GST)', (p) => inr(p.totalPaise), 'text-right'],
            ['Refunded', (p) => (p.refundedPaise ? inr(p.refundedPaise) : '—'), 'text-right'],
            ['Status', (p) => <Badge value={p.status} />],
            ['Invoice', (p) => (p.invoice ? <a className="text-brand-700 underline" target="_blank" rel="noreferrer" href={`/api/v1/admin/invoices/${p.invoice.id}/html`}>{p.invoice.number}</a> : '—')],
            ['', (p) => (can('payments.refund') && ['CAPTURED', 'PARTIALLY_REFUNDED'].includes(p.status) ? <Refund p={p} onDone={reload} /> : null), 'text-right'],
          ]}
        />
      )}
      {pager}
    </div>
  );
}

function Refund({ p, onDone }: { p: any; onDone: () => void }) {
  const max = (p.totalPaise - p.refundedPaise) / 100;
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(String(max));
  const [reason, setReason] = useState('');
  const [credits, setCredits] = useState('');
  const [wallet, setWallet] = useState('');
  const { busy, error, run } = useAction();
  return (
    <>
      <button className="btn btn-ghost" onClick={() => setOpen(true)}>Refund</button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Refund ${p.dealer?.displayName}`}>
        <form className="space-y-3" onSubmit={async (e) => {
          e.preventDefault();
          const ok = await run(() => api(`/admin/payments/${p.id}/refund`, { method: 'POST', body: { amount: Number(amount), reason, ...(credits ? { reverseCredits: Number(credits) } : {}), ...(wallet ? { reverseWallet: Number(wallet) } : {}) } }));
          if (ok !== undefined) { setOpen(false); onDone(); }
        }}>
          <p className="muted text-sm">Up to {inr(max * 100)} can be refunded. A credit note entry is added to the ledger.</p>
          <label className="block text-sm">Amount (₹)<input className="input" type="number" min={1} max={max} step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          <label className="block text-sm">Reverse lead credits (optional)<input className="input" type="number" min={0} step={1} value={credits} onChange={(e) => setCredits(e.target.value)} /></label>
          <label className="block text-sm">Reverse wallet balance ₹ (optional)<input className="input" type="number" min={0} step="0.01" value={wallet} onChange={(e) => setWallet(e.target.value)} /></label>
          <textarea className="input" rows={3} minLength={5} required placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <ErrorNote error={error} />
          <button className="btn btn-danger" disabled={busy}>Refund</button>
        </form>
      </Modal>
    </>
  );
}
