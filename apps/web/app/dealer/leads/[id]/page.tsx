'use client';

import Link from 'next/link';
import { use, useState } from 'react';
import { MessageCircle, Phone } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useDealer } from '@/components/dealer-context';
import { useDealerApi } from '@/lib/hooks';
import { dateTime, inr, timeLeft } from '@/lib/format';
import { Badge, ErrorNote, Field, Loading, Modal, Notice } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function LeadDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { dealerId } = useDealer();
  const { data: l, loading, reload } = useDealerApi<any>(`/dealer/leads/${id}`, dealerId);
  const [err, setErr] = useState<string | null>(null);
  const [act, setAct] = useState({ type: 'NOTE', note: '', dueAt: '' });
  const [modal, setModal] = useState<null | 'decline' | 'dispute'>(null);
  const [reason, setReason] = useState('');
  const [disputeReason, setDisputeReason] = useState('INVALID_CONTACT');
  const run = async (path: string, body?: unknown) => {
    setErr(null);
    try {
      await api(`/dealer/leads/${id}/${path}`, { method: 'POST', body, dealer: true });
      setModal(null);
      reload();
    } catch (e) {
      setErr(errorMessage(e));
    }
  };
  if (loading) return <Loading />;
  if (!l) return <ErrorNote error="Lead not found" />;
  const a = l.assignments[0];
  const pending = a?.status === 'ACTIVE';
  const mine = l.currentDealerId === dealerId;
  return (
    <div className="space-y-5">
      <Link href="/dealer/leads" className="text-sm text-brand-700">← All leads</Link>
      <div className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="h1">{l.name}</h1>
            <p className="text-slate-600">{l.type.replace('_', ' ').toLowerCase()} · received {dateTime(l.createdAt)}{l.city ? ` · ${l.city.name}` : ''}</p>
          </div>
          <Badge value={l.status} />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="space-y-1 text-sm">
            <p><span className="text-slate-500">Vehicle: </span>{l.listing ? <Link href={`/cars/${l.listing.slug}`} className="text-brand-700">{l.listing.title} ({inr(l.listing.pricePaise)})</Link> : `${l.model?.brand?.name} ${l.model?.name}`}</p>
            {l.preferredAt && <p><span className="text-slate-500">Preferred slot: </span>{dateTime(l.preferredAt)}</p>}
            {l.message && <p className="rounded bg-slate-50 p-2">“{l.message}”</p>}
            <p className="text-xs text-slate-500">Assignment: {a?.reason ?? 'automatic'} · {a?.creditsCharged ?? 0} credit(s)</p>
          </div>
          <div className="space-y-2">
            {l.contactVisible ? (
              <>
                <a href={`tel:${l.phone}`} className="btn btn-primary w-full"><Phone size={16} /> {l.phone}</a>
                <a href={`https://wa.me/${l.phone.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer" className="btn w-full bg-green-600 text-white"><MessageCircle size={16} /> WhatsApp</a>
                {l.email && <p className="text-center text-sm">{l.email}</p>}
              </>
            ) : (
              <Notice tone="warn">Contact details unlock when you accept the lead. {pending && <strong>Respond within {timeLeft(a.respondBy)}</strong>}</Notice>
            )}
          </div>
        </div>
        <ErrorNote error={err} />
        <div className="mt-4 flex flex-wrap gap-2">
          {pending && (
            <>
              <button className="btn btn-primary" onClick={() => run('accept')}>Accept lead</button>
              <button className="btn btn-secondary" onClick={() => setModal('decline')}>Decline</button>
            </>
          )}
          {mine && !pending && ['ACCEPTED', 'CONTACTED', 'FOLLOW_UP'].includes(l.status) &&
            [['CONTACTED', 'Mark contacted'], ['WON', 'Won (sold)'], ['LOST', 'Lost']].map(([s, label]) => (
              <button key={s} className="btn btn-secondary btn-sm" disabled={l.status === s} onClick={() => run('status', { status: s })}>{label}</button>
            ))}
          {mine && !pending && l.disputes.length === 0 && <button className="btn btn-ghost btn-sm" onClick={() => setModal('dispute')}>Raise dispute</button>}
        </div>
        {l.disputes.map((d: any) => <p key={d.id} className="mt-2 text-sm">Dispute ({d.reason.replace('_', ' ').toLowerCase()}): <Badge value={d.status} /> {d.resolutionNote}</p>)}
      </div>

      {mine && !pending && (
        <form
          className="card grid gap-3 p-5 sm:grid-cols-[150px_1fr_200px_auto] sm:items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            await run('activities', { type: act.type, note: act.note || undefined, ...(act.type === 'FOLLOW_UP' && act.dueAt ? { dueAt: new Date(act.dueAt).toISOString() } : {}) });
            setAct({ type: 'NOTE', note: '', dueAt: '' });
          }}
        >
          <Field label="Activity">
            <select className="input" value={act.type} onChange={(e) => setAct({ ...act, type: e.target.value })}>
              <option value="NOTE">Note</option>
              <option value="CALL">Call</option>
              <option value="WHATSAPP">WhatsApp</option>
              <option value="FOLLOW_UP">Schedule follow-up</option>
            </select>
          </Field>
          <Field label="Details"><input className="input" value={act.note} onChange={(e) => setAct({ ...act, note: e.target.value })} /></Field>
          {act.type === 'FOLLOW_UP' ? <Field label="Due"><input className="input" type="datetime-local" value={act.dueAt} onChange={(e) => setAct({ ...act, dueAt: e.target.value })} required /></Field> : <span />}
          <button className="btn btn-primary">Add</button>
        </form>
      )}

      <div className="card p-5">
        <h2 className="h2 mb-3">Timeline</h2>
        <ol className="space-y-3 border-l border-slate-200 pl-4">
          {l.activities.map((x: any) => (
            <li key={x.id} className="text-sm">
              <p className="text-xs text-slate-500">{dateTime(x.createdAt)} · {x.actor?.name ?? 'System'}</p>
              <p><strong className="font-medium">{x.type.replace('_', ' ').toLowerCase()}</strong>{x.note ? ` — ${x.note}` : ''}</p>
              {x.type === 'FOLLOW_UP' && (
                <p className="text-xs">
                  Due {dateTime(x.dueAt)} {x.doneAt ? <span className="text-green-700">· done</span> : mine && <button className="text-brand-700" onClick={() => run(`activities/${x.id}/done`)}>mark done</button>}
                </p>
              )}
            </li>
          ))}
        </ol>
      </div>

      <Modal open={modal === 'decline'} onClose={() => setModal(null)} title="Decline lead">
        <p className="mb-3 text-sm text-slate-600">The credit is refunded and the lead goes to another dealer.</p>
        <Field label="Reason"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} minLength={3} /></Field>
        <button className="btn btn-danger mt-3 w-full" disabled={reason.length < 3} onClick={() => run('decline', { reason })}>Decline</button>
      </Modal>
      <Modal open={modal === 'dispute'} onClose={() => setModal(null)} title="Raise a dispute">
        <p className="mb-3 text-sm text-slate-600">If upheld, the lead credit is refunded.</p>
        <Field label="Reason">
          <select className="input" value={disputeReason} onChange={(e) => setDisputeReason(e.target.value)}>
            <option value="INVALID_CONTACT">Invalid phone number</option>
            <option value="DUPLICATE">Duplicate lead</option>
            <option value="SPAM">Spam / fake</option>
            <option value="OUT_OF_AREA">Outside my service area</option>
            <option value="OTHER">Other</option>
          </select>
        </Field>
        <Field label="Details"><textarea className="input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <button className="btn btn-primary mt-3 w-full" onClick={() => run('dispute', { reason: disputeReason, details: reason || undefined })}>Submit dispute</button>
      </Modal>
    </div>
  );
}
