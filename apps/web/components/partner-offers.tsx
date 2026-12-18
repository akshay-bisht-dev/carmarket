'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { BadgeCheck } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { inr } from '@/lib/format';
import { useApp } from './providers';
import { ErrorNote, Field, Modal, Notice } from './ui';
import { PhoneVerify } from './phone-verify';

/* eslint-disable @typescript-eslint/no-explicit-any */
export function PartnerOffers({ type }: { type: 'FINANCE' | 'INSURANCE' }) {
  const { me } = useApp();
  const router = useRouter();
  const [amount, setAmount] = useState('600000');
  const [tenure, setTenure] = useState('60');
  const [data, setData] = useState<any>(null);
  const [pick, setPick] = useState<any>(null);
  const [d, setD] = useState<any>({ monthlyIncome: '', employment: 'SALARIED', vehicleValue: '', registrationYear: String(new Date().getFullYear() - 3), previousClaims: false });
  const [consent, setConsent] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const a = new URLSearchParams(location.search).get('amount');
    if (a) setAmount(a);
  }, []);
  useEffect(() => {
    const q = type === 'FINANCE' ? `&loanAmount=${amount || 1}&tenureMonths=${tenure}` : '';
    api(`/partners/offers?type=${type}${q}`).then(setData).catch(() => undefined);
  }, [type, amount, tenure]);
  const start = (o: any) => {
    if (!me) return router.push(`/login?next=${encodeURIComponent(location.pathname)}`);
    setPick(o);
    setDone(false);
    setErr(null);
  };
  return (
    <div>
      {type === 'FINANCE' && (
        <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-3">
          <Field label="Loan amount (₹)"><input className="input" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Tenure"><select className="input" value={tenure} onChange={(e) => setTenure(e.target.value)}>{[36, 48, 60, 72, 84].map((m) => <option key={m} value={m}>{m / 12} years</option>)}</select></Field>
        </div>
      )}
      <div className="space-y-3">
        {data?.items.map((o: any) => (
          <div key={o.id} className="card flex flex-wrap items-center gap-4 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{o.partner.name}</p>
              <p className="text-sm text-slate-600">{o.title}</p>
              <ul className="mt-1 flex flex-wrap gap-x-4 text-xs text-slate-600">
                {o.highlights.map((h: string) => <li key={h} className="flex items-center gap-1"><BadgeCheck size={12} className="text-green-600" /> {h}</li>)}
              </ul>
            </div>
            {type === 'FINANCE' ? (
              <div className="text-right text-sm">
                <p className="text-lg font-bold">{o.interestRateMin}%{o.interestRateMax ? `–${o.interestRateMax}%` : ''}</p>
                {o.indicativeEmiPaise && <p>EMI from {inr(o.indicativeEmiPaise)}</p>}
                <p className="text-xs text-slate-500">Up to {o.maxLtvPercent}% funding · fee {o.processingFeePercent}%</p>
              </div>
            ) : (
              <div className="text-right text-sm">
                <p className="text-lg font-bold">from {inr(o.premiumFromPaise)}/yr</p>
                <p className="text-xs text-slate-500">{o.coverType?.replace('_', ' ').toLowerCase()}</p>
              </div>
            )}
            <button className="btn btn-primary" onClick={() => start(o)}>Get quote</button>
          </div>
        ))}
        {data?.items.length === 0 && <p className="card p-6 text-center">No partner offers available right now.</p>}
      </div>
      {data && <p className="muted mt-3 text-xs">{data.disclaimer}</p>}
      <Modal open={!!pick} onClose={() => setPick(null)} title={`${type === 'FINANCE' ? 'Loan' : 'Insurance'} quote — ${pick?.partner.name ?? ''}`}>
        {!me?.phoneVerified ? (
          <PhoneVerify />
        ) : done ? (
          <Notice tone="success">Request sent. {pick?.partner.name} will contact you. Track it in My account → Loans & insurance.</Notice>
        ) : (
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const details =
                  type === 'FINANCE'
                    ? { loanAmount: Number(amount), tenureMonths: Number(tenure), monthlyIncome: d.monthlyIncome ? Number(d.monthlyIncome) : undefined, employment: d.employment }
                    : { vehicleValue: d.vehicleValue ? Number(d.vehicleValue) : undefined, registrationYear: Number(d.registrationYear), previousClaims: d.previousClaims };
                await api('/partners/enquiries', { method: 'POST', body: { type, partnerId: pick.partner.id, details, consent } });
                setDone(true);
              } catch (x) {
                setErr(errorMessage(x));
              }
            }}
          >
            {type === 'FINANCE' ? (
              <>
                <Field label="Net monthly income (₹)"><input className="input" type="number" value={d.monthlyIncome} onChange={(e) => setD({ ...d, monthlyIncome: e.target.value })} /></Field>
                <Field label="Employment"><select className="input" value={d.employment} onChange={(e) => setD({ ...d, employment: e.target.value })}><option value="SALARIED">Salaried</option><option value="SELF_EMPLOYED">Self-employed</option></select></Field>
              </>
            ) : (
              <>
                <Field label="Car value (₹)"><input className="input" type="number" value={d.vehicleValue} onChange={(e) => setD({ ...d, vehicleValue: e.target.value })} /></Field>
                <Field label="Registration year"><input className="input" type="number" value={d.registrationYear} onChange={(e) => setD({ ...d, registrationYear: e.target.value })} /></Field>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.previousClaims} onChange={(e) => setD({ ...d, previousClaims: e.target.checked })} /> I made a claim last year</label>
              </>
            )}
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
              I agree to share my name, mobile number and the details above with {pick?.partner.name} to get a quote.
            </label>
            <ErrorNote error={err} />
            <button className="btn btn-primary w-full" disabled={!consent}>Send request</button>
          </form>
        )}
      </Modal>
    </div>
  );
}
