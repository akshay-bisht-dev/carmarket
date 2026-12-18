'use client';

import { useState } from 'react';
import { BadgeCheck } from 'lucide-react';
import { api, currentDealerId, errorMessage } from '@/lib/api';
import { pay } from '@/lib/checkout';
import { useDealer } from '@/components/dealer-context';
import { useApp } from '@/components/providers';
import { useDealerApi } from '@/lib/hooks';
import { date, dateTime, inr } from '@/lib/format';
import { Badge, ErrorNote, Notice } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function Billing() {
  const { dealerId } = useDealer();
  const { me } = useApp();
  const sub = useDealerApi<any>('/dealer/billing/subscription', dealerId);
  const plans = useDealerApi<any>('/plans', dealerId);
  const payments = useDealerApi<any>('/dealer/billing/payments', dealerId);
  const invoices = useDealerApi<any[]>('/dealer/billing/invoices', dealerId);
  const [interval, setInterval] = useState('MONTHLY');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const current = sub.data?.current;
  const buy = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await pay(body, { name: me?.name ?? undefined, email: me?.email ?? undefined, contact: me?.phone ?? undefined });
      setMsg(ok);
      sub.reload();
      payments.reload();
      invoices.reload();
    } catch (e) {
      setErr(e instanceof Error && !('status' in e) ? e.message : errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const openInvoice = async (id: string) => {
    const res = await fetch(`/api/v1/dealer/billing/invoices/${id}/html`, { headers: { 'x-dealer-id': currentDealerId() ?? '' }, credentials: 'include' });
    const w = window.open('', '_blank');
    if (w) {
      w.document.write(await res.text());
      w.document.close();
    }
  };
  const gst = plans.data?.gstRatePercent ?? 18;
  return (
    <div className="space-y-6">
      <h1 className="h1">Plan & billing</h1>
      {msg && <Notice tone="success">{msg}</Notice>}
      <ErrorNote error={err} />
      {current && (
        <div className="card flex flex-wrap items-center gap-4 p-5">
          <div className="flex-1">
            <p className="text-lg font-semibold">{current.plan.name} · {current.plan.interval.toLowerCase()}</p>
            <p className="muted">Current period {date(current.currentPeriodStart)} – {date(current.currentPeriodEnd)} · {current.autoRenew ? 'renews automatically' : 'auto-renew is off'}</p>
          </div>
          <Badge value={current.status} />
          {current.autoRenew && current.plan.pricePaise > 0 && (
            <button className="btn btn-ghost btn-sm" onClick={async () => { await api('/dealer/billing/subscription/cancel', { method: 'POST', dealer: true }).catch((e) => setErr(errorMessage(e))); sub.reload(); }}>Turn off auto-renew</button>
          )}
        </div>
      )}
      <section>
        <div className="mb-3 flex items-center gap-2">
          <h2 className="h2 flex-1">Plans</h2>
          {['MONTHLY', 'QUARTERLY', 'YEARLY'].map((i) => <button key={i} className={`chip ${interval === i ? 'chip-on' : ''}`} onClick={() => setInterval(i)}>{i.toLowerCase()}</button>)}
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {plans.data?.plans.filter((p: any) => p.pricePaise === 0 || p.interval === interval).map((p: any) => (
            <div key={p.id} className={`card flex flex-col p-5 ${current?.planId === p.id ? 'border-brand-600 ring-2 ring-brand-100' : ''}`}>
              <p className="text-lg font-semibold">{p.name}</p>
              <p className="mt-1 text-2xl font-bold">{p.pricePaise ? inr(p.pricePaise) : 'Free'}<span className="text-sm font-normal text-slate-500">{p.pricePaise ? ` / ${p.interval.toLowerCase().replace('ly', '')} + ${gst}% GST` : ''}</span></p>
              <ul className="my-4 space-y-1 text-sm">
                {p.features.map((f: string) => <li key={f} className="flex items-center gap-2"><BadgeCheck size={14} className="text-green-600" /> {f}</li>)}
              </ul>
              <div className="mt-auto">
                {current?.planId === p.id ? (
                  <p className="text-sm font-semibold text-brand-700">Current plan</p>
                ) : p.pricePaise > 0 ? (
                  <button className="btn btn-primary w-full" disabled={busy} onClick={() => buy({ purpose: 'SUBSCRIPTION', planId: p.id }, `You are now on ${p.name}. A GST invoice has been issued.`)}>Choose {p.name}</button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h2 className="h2 mb-3">Lead credit packs</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {plans.data?.creditPacks.map((c: any) => (
            <div key={c.id} className="card flex items-center justify-between p-4">
              <span><span className="block font-semibold">{c.credits} credits</span><span className="text-sm text-slate-600">{inr(c.pricePaise)} + GST</span></span>
              <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => buy({ purpose: 'LEAD_CREDITS', packId: c.id }, `${c.credits} lead credits added.`)}>Buy</button>
            </div>
          ))}
        </div>
      </section>
      <section className="card overflow-x-auto p-5">
        <h2 className="h2 mb-3">Payments</h2>
        <table className="table">
          <thead><tr><th>Date</th><th>Description</th><th className="text-right">Amount</th><th className="text-right">GST</th><th className="text-right">Total</th><th>Status</th></tr></thead>
          <tbody>
            {payments.data?.items.map((p: any) => (
              <tr key={p.id}><td className="text-xs">{dateTime(p.createdAt)}</td><td>{p.metadata?.description ?? p.purpose}</td><td className="text-right">{inr(p.amountPaise)}</td><td className="text-right">{inr(p.taxPaise)}</td><td className="text-right">{inr(p.totalPaise)}</td><td><Badge value={p.status} /></td></tr>
            ))}
          </tbody>
        </table>
        {payments.data?.items.length === 0 && <p className="muted mt-2">No payments yet.</p>}
      </section>
      <section className="card overflow-x-auto p-5">
        <h2 className="h2 mb-3">GST invoices</h2>
        <table className="table">
          <thead><tr><th>Invoice no.</th><th>Date</th><th className="text-right">Total</th><th /></tr></thead>
          <tbody>
            {invoices.data?.map((i) => (
              <tr key={i.id}><td>{i.number}</td><td>{date(i.issuedAt)}</td><td className="text-right">{inr(i.totalPaise)}</td><td><button className="text-brand-700" onClick={() => openInvoice(i.id)}>View / print</button></td></tr>
            ))}
          </tbody>
        </table>
        {invoices.data?.length === 0 && <p className="muted mt-2">No invoices yet.</p>}
      </section>
    </div>
  );
}
