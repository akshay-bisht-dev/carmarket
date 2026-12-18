'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { inr } from '@/lib/format';
import { ErrorNote, Field, Stat } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function LoanEligibility() {
  const [f, setF] = useState({ monthlyIncome: '75000', existingEmi: '0', rate: '9.5', tenureMonths: '60', employment: 'SALARIED' });
  const [r, setR] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="h1 mb-6">Car loan eligibility</h1>
      <form
        className="card grid gap-4 p-5 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            setR(await api(`/pricing/loan-eligibility?${new URLSearchParams(f)}`));
            setErr(null);
          } catch (x) {
            setErr(errorMessage(x));
          }
        }}
      >
        <Field label="Net monthly income (₹)"><input className="input" type="number" value={f.monthlyIncome} onChange={set('monthlyIncome')} required /></Field>
        <Field label="Existing EMIs (₹/month)"><input className="input" type="number" value={f.existingEmi} onChange={set('existingEmi')} /></Field>
        <Field label="Employment"><select className="input" value={f.employment} onChange={set('employment')}><option value="SALARIED">Salaried</option><option value="SELF_EMPLOYED">Self-employed</option></select></Field>
        <Field label="Tenure"><select className="input" value={f.tenureMonths} onChange={set('tenureMonths')}>{[24, 36, 48, 60, 72, 84].map((m) => <option key={m} value={m}>{m / 12} years</option>)}</select></Field>
        <div className="sm:col-span-2"><button className="btn btn-primary">Check eligibility</button></div>
        <div className="sm:col-span-2"><ErrorNote error={err} /></div>
      </form>
      {r && (
        <div className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Stat label="You could borrow up to" value={inr(r.maxLoanPaise)} sub="Estimate" />
            <Stat label="Affordable EMI" value={inr(r.maxEmiPaise)} sub={`${r.foirPercent}% of income (FOIR)`} />
          </div>
          <p className="muted text-xs">{r.disclaimer}</p>
          <Link href={`/finance?amount=${Math.round(r.maxLoanPaise / 100)}`} className="btn btn-primary">Compare loan offers</Link>
        </div>
      )}
    </div>
  );
}
