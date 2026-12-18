'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BadgeCheck, Star } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { date, inr } from '@/lib/format';
import { useApp } from './providers';
import { ErrorNote, Field, Modal, Notice } from './ui';
import { PhoneVerify } from './phone-verify';

interface Variant { id: string; name: string; fuel: string; transmission: string; exShowroomPaise: number }
interface City { id: string; name: string; slug: string }
interface OnRoad {
  components: Array<{ label: string; amountPaise: number; kind: 'VERIFIED' | 'ESTIMATE'; note?: string }>;
  totalPaise: number;
  kind: 'VERIFIED' | 'ESTIMATE';
  disclaimer: string;
  offers: Array<{ id: string; title: string; discountPaise: number; dealer: { displayName: string } }>;
}

export function useCities() {
  const [cities, setCities] = useState<City[]>([]);
  useEffect(() => {
    api<City[]>('/geo/cities').then(setCities).catch(() => undefined);
  }, []);
  return cities;
}

export function OnRoadCalculator({ variants, modelId, initialVariant }: { variants: Variant[]; modelId?: string; initialVariant?: string }) {
  const cities = useCities();
  const [variantId, setVariantId] = useState(initialVariant ?? variants[0]?.id ?? '');
  const [cityId, setCityId] = useState('');
  const [data, setData] = useState<OnRoad | null>(null);
  const [history, setHistory] = useState<Array<{ exShowroomPaise: number; kind: string; effectiveFrom: string }>>([]);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!cityId && cities.length) {
      const saved = localStorage.getItem('cm_city');
      setCityId(cities.find((c) => c.slug === saved)?.id ?? cities.find((c) => c.slug === 'pune')?.id ?? cities[0].id);
    }
  }, [cities, cityId]);
  useEffect(() => {
    if (!variantId || !cityId) return;
    setErr(null);
    api<OnRoad>(`/pricing/on-road?variantId=${variantId}&cityId=${cityId}`).then(setData).catch((e) => setErr(errorMessage(e)));
    api(`/pricing/history?variantId=${variantId}&cityId=${cityId}`).then(setHistory).catch(() => setHistory([]));
  }, [variantId, cityId]);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Variant">
          <select className="input" value={variantId} onChange={(e) => setVariantId(e.target.value)}>
            {variants.map((v) => <option key={v.id} value={v.id}>{v.name} — {inr(v.exShowroomPaise, { compact: true })}</option>)}
          </select>
        </Field>
        <Field label="City">
          <select
            className="input"
            value={cityId}
            onChange={(e) => {
              setCityId(e.target.value);
              const c = cities.find((x) => x.id === e.target.value);
              if (c) localStorage.setItem('cm_city', c.slug);
            }}
          >
            {cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
      </div>
      <ErrorNote error={err} />
      {data && (
        <>
          <table className="table">
            <tbody>
              {data.components.map((c) => (
                <tr key={c.label}>
                  <td>
                    {c.label}
                    {c.note && <span className="block text-xs text-slate-500">{c.note}</span>}
                  </td>
                  <td className="text-right">
                    {inr(c.amountPaise)}
                    <span className={`block text-[11px] ${c.kind === 'VERIFIED' ? 'text-green-700' : 'text-amber-700'}`}>{c.kind === 'VERIFIED' ? 'verified' : 'estimate'}</span>
                  </td>
                </tr>
              ))}
              <tr>
                <td className="font-semibold">On-road price</td>
                <td className="text-right text-lg font-bold">{inr(data.totalPaise)}</td>
              </tr>
            </tbody>
          </table>
          <p className="flex items-start gap-1 text-xs text-slate-500">
            {data.kind === 'VERIFIED' ? <BadgeCheck size={14} className="text-green-600" /> : null}
            {data.disclaimer}
          </p>
          {data.offers.length > 0 && (
            <Notice tone="success">
              {data.offers.map((o) => (
                <span key={o.id} className="block">{o.dealer.displayName}: {o.title} — save {inr(o.discountPaise)}</span>
              ))}
            </Notice>
          )}
          {history.length > 1 && (
            <div>
              <p className="mb-1 text-sm font-semibold">Ex-showroom price history</p>
              <ul className="text-sm">
                {history.map((h, i) => (
                  <li key={i} className="flex justify-between border-b border-slate-100 py-1">
                    <span>From {date(h.effectiveFrom)}</span>
                    <span>{inr(h.exShowroomPaise)} <span className="text-xs text-slate-500">{h.kind.toLowerCase()}</span></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {modelId && <BestOfferButton modelId={modelId} cityId={cityId} />}
        </>
      )}
    </div>
  );
}

export function BestOfferButton({ modelId, cityId }: { modelId: string; cityId: string }) {
  const { me } = useApp();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<'BEST_OFFER' | 'TEST_DRIVE'>('BEST_OFFER');
  const [when, setWhen] = useState('');
  const [message, setMessage] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const start = (t: typeof type) => {
    if (!me) return router.push(`/login?next=${encodeURIComponent(location.pathname)}`);
    setType(t);
    setDone(null);
    setErr(null);
    setOpen(true);
  };
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <button className="btn btn-primary" onClick={() => start('BEST_OFFER')}>Get best offer</button>
        <button className="btn btn-secondary" onClick={() => start('TEST_DRIVE')}>Book test drive</button>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={type === 'BEST_OFFER' ? 'Get the best offer from verified dealers' : 'Book a test drive'}>
        {!me?.phoneVerified ? (
          <PhoneVerify />
        ) : done ? (
          <Notice tone="success">{done}</Notice>
        ) : (
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const r = await api<{ duplicate: boolean; status: string }>('/leads', {
                  method: 'POST',
                  body: { type, modelId, cityId, message: message || undefined, ...(type === 'TEST_DRIVE' ? { preferredAt: new Date(when).toISOString() } : {}) },
                });
                setDone(r.duplicate ? 'You already have an open request for this car.' : 'Request sent. A verified dealer near you will call you shortly.');
              } catch (x) {
                setErr(errorMessage(x));
              }
            }}
          >
            {type === 'TEST_DRIVE' && (
              <Field label="Preferred date & time">
                <input type="datetime-local" className="input" min={new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 16)} value={when} onChange={(e) => setWhen(e.target.value)} required />
              </Field>
            )}
            <Field label="Message (optional)"><textarea className="input" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
            <p className="text-xs text-slate-500">We will share your request with one verified dealer in your city. Your number: {me.phone}</p>
            <ErrorNote error={err} />
            <button className="btn btn-primary w-full">Send request</button>
          </form>
        )}
      </Modal>
    </>
  );
}

interface Review { id: string; rating: number; title: string; body: string; ownership: string | null; createdAt: string; user: { name: string } }

export function Stars({ n, size = 14 }: { n: number; size?: number }) {
  return (
    <span className="inline-flex" aria-label={`${n} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={size} className={i <= Math.round(n) ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} />)}
    </span>
  );
}

export function ModelReviews({ modelId }: { modelId: string }) {
  const { me } = useApp();
  const router = useRouter();
  const [data, setData] = useState<{ items: Review[]; total: number; average: number | null; distribution: Record<string, number> } | null>(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ rating: 5, title: '', body: '', ownership: 'OWNER' });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api(`/reviews/models/${modelId}?pageSize=10`).then(setData).catch(() => undefined);
  }, [modelId]);
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          {data?.average ? (
            <p className="flex items-center gap-2"><span className="text-2xl font-bold">{data.average.toFixed(1)}</span><Stars n={data.average} size={18} /><span className="muted">({data.total})</span></p>
          ) : (
            <p className="muted">No reviews yet — be the first.</p>
          )}
        </div>
        <button className="btn btn-secondary btn-sm" onClick={() => (me ? setOpen(true) : router.push(`/login?next=${encodeURIComponent(location.pathname)}`))}>Write a review</button>
      </div>
      <ul className="mt-4 space-y-4">
        {data?.items.map((r) => (
          <li key={r.id} className="border-b border-slate-100 pb-4">
            <Stars n={r.rating} />
            <p className="font-semibold">{r.title}</p>
            <p className="mt-1 text-sm text-slate-700">{r.body}</p>
            <p className="mt-1 text-xs text-slate-500">{r.user.name} · {r.ownership === 'OWNER' ? 'Owner' : r.ownership === 'TEST_DRIVE' ? 'After a test drive' : 'Rented'} · {date(r.createdAt)}</p>
          </li>
        ))}
      </ul>
      <Modal open={open} onClose={() => setOpen(false)} title="Your review">
        {msg ? (
          <Notice tone="success">{msg}</Notice>
        ) : (
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const r = await api<{ status: string }>(`/reviews/models/${modelId}`, { method: 'PUT', body: f });
                setMsg(r.status === 'PUBLISHED' ? 'Thanks! Your review is live.' : 'Thanks! Your review will appear after moderation. You can only have one review per model — submitting again updates it.');
              } catch (x) {
                setErr(errorMessage(x));
              }
            }}
          >
            <Field label="Rating">
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((i) => (
                  <button type="button" key={i} onClick={() => setF({ ...f, rating: i })} aria-label={`${i} stars`}>
                    <Star size={28} className={i <= f.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} />
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Title"><input className="input" minLength={3} maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required /></Field>
            <Field label="Review" hint="At least 30 characters"><textarea className="input" rows={5} minLength={30} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} required /></Field>
            <Field label="Experience">
              <select className="input" value={f.ownership} onChange={(e) => setF({ ...f, ownership: e.target.value })}>
                <option value="OWNER">I own this car</option>
                <option value="TEST_DRIVE">I test-drove it</option>
                <option value="RENTAL">I rented it</option>
              </select>
            </Field>
            <ErrorNote error={err} />
            <button className="btn btn-primary w-full">Submit review</button>
          </form>
        )}
      </Modal>
    </div>
  );
}
