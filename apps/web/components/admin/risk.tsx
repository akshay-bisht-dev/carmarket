'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react';
import Link from 'next/link';
import { ShieldAlert, ShieldCheck, ShieldQuestion } from 'lucide-react';
import { api } from '@/lib/api';
import { useAction } from '@/lib/hooks';
import { dateTime, inr } from '@/lib/format';
import { Badge, ErrorNote, Modal } from '../ui';

export const SIGNAL_LABEL: Record<string, string> = {
  DUPLICATE_REGISTRATION: 'Duplicate registration number',
  DUPLICATE_VIN: 'Duplicate VIN',
  PRICE_ANOMALY: 'Price far below market',
  NEW_ACCOUNT: 'New seller account',
  LISTING_VELOCITY: 'Many listings in 24 hours',
  ENQUIRY_VELOCITY: 'Burst of enquiries',
};

/** Risk level with an icon and a word, so it never relies on colour alone. */
export function RiskBadge({ score, hold = 60 }: { score: number; hold?: number }) {
  if (!score) return <span className="muted text-xs">—</span>;
  const level = score >= hold ? 'High' : score >= hold / 2 ? 'Medium' : 'Low';
  const cls = level === 'High' ? 'bg-red-50 text-red-800 ring-red-200' : level === 'Medium' ? 'bg-amber-50 text-amber-900 ring-amber-200' : 'bg-slate-50 text-slate-700 ring-slate-200';
  const Icon = level === 'Low' ? ShieldQuestion : ShieldAlert;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${cls}`} title={`Risk score ${score} of 100`}>
      <Icon size={12} aria-hidden /> {level} · {score}
    </span>
  );
}

/** Plain-language explanation of one flag's evidence. */
export function FlagDetails({ flag }: { flag: any }) {
  const d = flag.details ?? {};
  return (
    <div className="text-sm">
      <p>{d.reason ?? SIGNAL_LABEL[flag.signal]}</p>
      {flag.signal === 'PRICE_ANOMALY' && d.estimatePaise && (
        <p className="muted text-xs">Asking {inr(d.pricePaise)} vs estimated {inr(d.estimatePaise)} ({d.method})</p>
      )}
      {Array.isArray(d.listings) && d.listings.length > 0 && (
        <ul className="mt-1 list-disc pl-5 text-xs">
          {d.listings.map((x: any) => <li key={x.id}><Link className="text-brand-700 underline" href={`/admin/listings/${x.id}`}>{x.title}</Link> — {String(x.status).replace(/_/g, ' ').toLowerCase()}</li>)}
        </ul>
      )}
    </div>
  );
}

/** Clear (false alarm) or confirm (fraud) one open flag, with a note for the audit log. */
export function ReviewFlag({ flag, onDone }: { flag: any; onDone: () => void }) {
  const [decision, setDecision] = useState<'CLEARED' | 'CONFIRMED' | null>(null);
  const [note, setNote] = useState('');
  const { busy, error, run } = useAction();
  if (flag.status !== 'OPEN') {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-600">
        {flag.status === 'CLEARED' ? <ShieldCheck size={13} aria-hidden /> : <ShieldAlert size={13} aria-hidden />}
        {flag.status === 'CLEARED' ? 'Cleared' : 'Confirmed'} by {flag.reviewedBy?.name ?? 'staff'} · {dateTime(flag.reviewedAt)}
        {flag.reviewNote && <> — “{flag.reviewNote}”</>}
      </span>
    );
  }
  return (
    <>
      <span className="inline-flex gap-2">
        <button className="btn btn-secondary btn-sm" onClick={() => setDecision('CLEARED')}>Clear</button>
        <button className="btn btn-ghost btn-sm" onClick={() => setDecision('CONFIRMED')}>Confirm fraud</button>
      </span>
      <Modal open={decision !== null} onClose={() => setDecision(null)} title={decision === 'CLEARED' ? 'Clear this flag (false alarm)' : 'Confirm this flag as fraud'}>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run(() => api(`/admin/risk/flags/${flag.id}/review`, { method: 'POST', body: { status: decision, note } }));
            if (ok !== undefined) { setDecision(null); setNote(''); onDone(); }
          }}
        >
          <p className="muted text-sm">
            {decision === 'CLEARED'
              ? 'The flag stops counting towards the risk score and is not raised again for this listing.'
              : 'Confirming records the finding. Reject the listing or suspend the account separately if needed.'}
          </p>
          <textarea className="input" rows={3} minLength={3} required placeholder="What did you check?" value={note} onChange={(e) => setNote(e.target.value)} />
          <ErrorNote error={error} />
          <button className={`btn ${decision === 'CONFIRMED' ? 'btn-danger' : 'btn-primary'}`} disabled={busy}>Save</button>
        </form>
      </Modal>
    </>
  );
}

export function FlagStatus({ status }: { status: string }) {
  return <Badge value={status === 'OPEN' ? 'PENDING' : status === 'CLEARED' ? 'APPROVED' : 'REJECTED'}>{status.toLowerCase()}</Badge>;
}
