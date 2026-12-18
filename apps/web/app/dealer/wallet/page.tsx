'use client';

import { useState } from 'react';
import { errorMessage } from '@/lib/api';
import { pay } from '@/lib/checkout';
import { useDealer } from '@/components/dealer-context';
import { useDealerApi } from '@/lib/hooks';
import { dateTime, inr } from '@/lib/format';
import { ErrorNote, Notice, Pager, Stat } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function Wallet() {
  const { dealerId } = useDealer();
  const [page, setPage] = useState(1);
  const wallet = useDealerApi<any>('/dealer/wallet', dealerId);
  const ledger = useDealerApi<any>(`/dealer/wallet/ledger?page=${page}`, dealerId);
  const [amount, setAmount] = useState('5000');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="space-y-6">
      <h1 className="h1">Wallet & lead credits</h1>
      {msg && <Notice tone="success">{msg}</Notice>}
      <ErrorNote error={err} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Stat label="Wallet balance" value={wallet.data ? inr(wallet.data.balancePaise) : '—'} sub="Used for featured listings and campaigns" />
        <Stat label="Lead credits" value={wallet.data?.leadCredits ?? '—'} sub="One credit is used per accepted lead assignment; refunded on expiry, decline or upheld dispute" />
      </div>
      <form
        className="card flex flex-wrap items-end gap-2 p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr(null);
          try {
            await pay({ purpose: 'WALLET_TOPUP', amount: Number(amount) });
            setMsg('Wallet topped up');
            wallet.reload();
            ledger.reload();
          } catch (x) {
            setErr(x instanceof Error && !('status' in x) ? x.message : errorMessage(x));
          }
        }}
      >
        <label className="block"><span className="label">Top up (₹, min 500)</span><input className="input w-40" type="number" min={500} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
        <button className="btn btn-primary">Add money</button>
        <span className="text-xs text-slate-500">GST is added at checkout.</span>
      </form>
      <section className="card overflow-x-auto p-5">
        <h2 className="h2 mb-3">Ledger</h2>
        <p className="muted mb-3 text-xs">Entries are append-only and cannot be edited.</p>
        <table className="table">
          <thead><tr><th>Date</th><th>Type</th><th>Description</th><th className="text-right">Change</th><th className="text-right">Balance after</th></tr></thead>
          <tbody>
            {ledger.data?.items.map((e: any) => (
              <tr key={e.id}>
                <td className="text-xs">{dateTime(e.createdAt)}</td>
                <td className="text-xs">{e.type.replace(/_/g, ' ').toLowerCase()} {e.currency === 'CREDIT' && <span className="text-slate-500">(credits)</span>}</td>
                <td>{e.description}</td>
                <td className={`text-right ${e.amount < 0 ? 'text-red-700' : 'text-green-700'}`}>{e.currency === 'CREDIT' ? e.amount : inr(e.amount)}</td>
                <td className="text-right">{e.currency === 'CREDIT' ? e.balanceAfter : inr(e.balanceAfter)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {ledger.data && <Pager page={page} totalPages={ledger.data.totalPages} onPage={setPage} />}
      </section>
    </div>
  );
}
