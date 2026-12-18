'use client';

import { use, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useDealer } from '@/components/dealer-context';
import { useDealerApi } from '@/lib/hooks';
import { ListingEditor } from '@/components/listing-editor';
import { date, inr } from '@/lib/format';
import { ErrorNote, Field, Notice } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function InventoryItem({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { dealerId } = useDealer();
  const { data, reload } = useDealerApi<any>(`/dealer/inventory/${id}`, dealerId);
  const plans = useDealerApi<any>('/plans', dealerId);
  const [days, setDays] = useState(7);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const act = async (path: string, body: unknown, ok: string) => {
    setErr(null);
    setMsg(null);
    try {
      await api(`/dealer/inventory/${id}/${path}`, { method: 'POST', body, dealer: true });
      setMsg(ok);
      reload();
      setEditorKey((k) => k + 1);
    } catch (e) {
      setErr(errorMessage(e));
    }
  };
  return (
    <div className="space-y-6">
      <h1 className="h1">Inventory item</h1>
      {msg && <Notice tone="success">{msg}</Notice>}
      <ErrorNote error={err} />
      {data && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="card space-y-2 p-4">
            <h2 className="h2">Availability</h2>
            <div className="flex flex-wrap gap-1.5">
              {['IN_STOCK', 'RESERVED', 'ON_ORDER', 'SOLD'].map((a) => (
                <button key={a} className={`chip ${data.availability === a ? 'chip-on' : ''}`} onClick={() => act('availability', { availability: a }, 'Availability updated')}>{a.replace('_', ' ').toLowerCase()}</button>
              ))}
            </div>
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const v = Number((e.currentTarget.elements.namedItem('stock') as HTMLInputElement).value);
                act('availability', { availability: data.availability, stockCount: v }, 'Stock count updated');
              }}
            >
              <Field label="Units"><input name="stock" className="input w-24" type="number" min={0} defaultValue={data.stockCount} /></Field>
              <button className="btn btn-secondary btn-sm">Update</button>
            </form>
          </div>
          <div className="card space-y-2 p-4">
            <h2 className="h2">Status</h2>
            <p className="text-sm">Current: {data.status.replace('_', ' ').toLowerCase()}</p>
            <div className="flex flex-wrap gap-2">
              {['ACTIVE', 'INACTIVE'].includes(data.status) && <button className="btn btn-secondary btn-sm" onClick={() => act('status', { status: 'SOLD' }, 'Marked as sold')}>Mark sold</button>}
              {data.status === 'ACTIVE' && <button className="btn btn-secondary btn-sm" onClick={() => act('status', { status: 'INACTIVE' }, 'Taken offline')}>Take offline</button>}
              {data.status === 'PENDING_APPROVAL' && <button className="btn btn-secondary btn-sm" onClick={() => act('status', { status: 'DRAFT' }, 'Moved back to draft')}>Withdraw</button>}
            </div>
          </div>
          <div className="card space-y-2 p-4">
            <h2 className="h2">Feature this car</h2>
            {data.featuredUntil && new Date(data.featuredUntil) > new Date() ? <p className="text-sm text-green-700">Featured until {date(data.featuredUntil)}</p> : <p className="muted">Show at the top of search results.</p>}
            {data.status === 'ACTIVE' && (
              <div className="flex items-end gap-2">
                <Field label="Days"><select className="input w-24" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[3, 7, 15, 30].map((d) => <option key={d}>{d}</option>)}</select></Field>
                <button className="btn btn-primary btn-sm" onClick={() => act('feature', { days }, `Featured for ${days} days (paid from wallet)`)}>Feature</button>
              </div>
            )}
            {plans.data && <p className="text-xs text-slate-500">Price from wallet; plan featured slots are used first.</p>}
          </div>
        </div>
      )}
      {data?.priceHistory?.length > 1 && (
        <details className="card p-4 text-sm">
          <summary className="cursor-pointer font-medium">Price history</summary>
          <ul className="mt-2">{data.priceHistory.map((p: any, i: number) => <li key={i}>{date(p.createdAt)} — {inr(p.pricePaise)}</li>)}</ul>
        </details>
      )}
      <ListingEditor key={editorKey} mode="dealer" id={id} />
    </div>
  );
}
