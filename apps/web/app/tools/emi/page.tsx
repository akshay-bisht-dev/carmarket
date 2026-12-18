'use client';

import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { inr } from '@/lib/format';
import { ErrorNote, Field, Stat } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function EmiTool() {
  const [f, setF] = useState({ price: '800000', downPayment: '150000', rate: '9.5', tenureMonths: '60' });
  const [r, setR] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const p = new URLSearchParams(location.search).get('amount');
    if (p) setF((x) => ({ ...x, price: p, downPayment: '0' }));
  }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      api(`/pricing/emi?${new URLSearchParams(f)}`).then((x) => { setR(x); setErr(null); }).catch((e) => setErr(errorMessage(e)));
    }, 250);
    return () => clearTimeout(t);
  }, [f]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="h1 mb-6">EMI calculator</h1>
      <div className="card grid gap-4 p-5 sm:grid-cols-4">
        <Field label="Car price (₹)"><input className="input" type="number" value={f.price} onChange={set('price')} /></Field>
        <Field label="Down payment (₹)"><input className="input" type="number" value={f.downPayment} onChange={set('downPayment')} /></Field>
        <Field label="Interest rate (% p.a.)"><input className="input" type="number" step="0.05" value={f.rate} onChange={set('rate')} /></Field>
        <Field label="Tenure">
          <select className="input" value={f.tenureMonths} onChange={set('tenureMonths')}>
            {[12, 24, 36, 48, 60, 72, 84].map((m) => <option key={m} value={m}>{m / 12} years</option>)}
          </select>
        </Field>
      </div>
      <div className="mt-4"><ErrorNote error={err} /></div>
      {r && (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Stat label="Monthly EMI" value={inr(r.emiPaise)} />
            <Stat label="Total interest" value={inr(r.totalInterestPaise)} />
            <Stat label="Total payable" value={inr(r.totalPayablePaise)} sub={`Loan amount ${inr(r.principalPaise)}`} />
          </div>
          <div className="card mt-4 overflow-x-auto p-5">
            <h2 className="h2 mb-3">Year-wise repayment</h2>
            <table className="table">
              <thead><tr><th>Year</th><th className="text-right">Principal paid</th><th className="text-right">Interest paid</th><th className="text-right">Balance</th></tr></thead>
              <tbody>
                {r.schedule.map((s: any) => (
                  <tr key={s.year}><td>{s.year}</td><td className="text-right">{inr(s.principalPaise)}</td><td className="text-right">{inr(s.interestPaise)}</td><td className="text-right">{inr(s.balancePaise)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
