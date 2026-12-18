'use client';

import { useState } from 'react';
import { useApi } from '@/lib/hooks';
import { date } from '@/lib/format';
import { Badge, Loading } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function Referrals() {
  const { data, loading } = useApi<any>('/growth/referrals');
  const [copied, setCopied] = useState(false);
  if (loading) return <Loading />;
  const link = typeof window !== 'undefined' && data ? `${location.origin}/register?ref=${data.code}` : '';
  return (
    <div className="space-y-6">
      <h1 className="h1">Refer a friend</h1>
      <div className="card p-5">
        <p className="text-slate-700">Share your code. When a friend signs up and verifies their mobile number, the referral qualifies. Dealers who refer other dealers earn free lead credits.</p>
        <p className="mt-4 text-3xl font-bold tracking-widest text-brand-700">{data?.code}</p>
        <div className="mt-3 flex gap-2">
          <input className="input" readOnly value={link} aria-label="Referral link" />
          <button className="btn btn-secondary" onClick={() => { navigator.clipboard.writeText(link); setCopied(true); }}>{copied ? 'Copied' : 'Copy'}</button>
          <a className="btn bg-green-600 text-white" href={`https://wa.me/?text=${encodeURIComponent(`Find your next car on CarMarket: ${link}`)}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
        </div>
      </div>
      <div className="card p-5">
        <h2 className="h2 mb-3">Your referrals</h2>
        {data?.referrals.length === 0 && <p className="muted">No referrals yet.</p>}
        <ul className="divide-y divide-slate-100">
          {data?.referrals.map((r: any) => (
            <li key={r.id} className="flex justify-between py-2 text-sm"><span>{r.referee?.name ?? 'Friend'} · {date(r.createdAt)}</span><Badge value={r.status} /></li>
          ))}
        </ul>
      </div>
    </div>
  );
}
