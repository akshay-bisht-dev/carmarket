'use client';

import { useState } from 'react';
import { emiCalc, inr } from '@/lib/format';

/** Interactive EMI estimate (all values in rupees). */
export function EmiWidget({ price }: { price: number }) {
  const [down, setDown] = useState(Math.round(price * 0.2));
  const [rate, setRate] = useState(9.5);
  const [months, setMonths] = useState(60);
  const principal = Math.max(0, price - down);
  const e = principal > 0 ? emiCalc(principal, rate, months) : 0;
  return (
    <div className="space-y-3">
      <p className="text-2xl font-bold">{inr(Math.round(e) * 100)}<span className="text-sm font-normal text-slate-500"> /month</span></p>
      <label className="block text-sm">
        Down payment: <strong>{inr(down * 100)}</strong>
        <input type="range" className="w-full accent-brand-600" min={0} max={Math.round(price * 0.9)} step={5000} value={down} onChange={(x) => setDown(Number(x.target.value))} />
      </label>
      <label className="block text-sm">
        Interest rate: <strong>{rate}%</strong>
        <input type="range" className="w-full accent-brand-600" min={7} max={18} step={0.25} value={rate} onChange={(x) => setRate(Number(x.target.value))} />
      </label>
      <label className="block text-sm">
        Tenure: <strong>{months / 12} years</strong>
        <input type="range" className="w-full accent-brand-600" min={12} max={84} step={12} value={months} onChange={(x) => setMonths(Number(x.target.value))} />
      </label>
      <p className="text-xs text-slate-500">Total interest {inr(Math.round(e * months - principal) * 100)}. Indicative only; actual rates depend on the lender.</p>
    </div>
  );
}
