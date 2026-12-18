'use client';

import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useDealer } from '@/components/dealer-context';
import { useDealerApi } from '@/lib/hooks';
import { date, inr } from '@/lib/format';
import { Badge, ErrorNote, Field, Modal } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function Offers() {
  const { dealerId } = useDealer();
  const { data, reload } = useDealerApi<any[]>('/dealer/offers', dealerId);
  const [models, setModels] = useState<any[]>([]);
  const [edit, setEdit] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api('/catalog/models').then((r) => setModels(r.items)).catch(() => undefined);
  }, []);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="h1">Offers</h1>
        <button className="btn btn-primary" onClick={() => setEdit({ title: '', description: '', modelId: '', discount: '', validFrom: today, validTo: new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10), isActive: true })}>New offer</button>
      </div>
      <p className="muted mb-4">Offers appear on model pages and in on-road price quotes for customers near your branches.</p>
      <div className="space-y-2">
        {data?.map((o) => (
          <div key={o.id} className="card flex flex-wrap items-center gap-3 p-4">
            <div className="flex-1">
              <p className="font-semibold">{o.model?.name ? `${o.model.name}: ` : ''}{o.title} — {inr(o.discountPaise)}</p>
              <p className="text-sm text-slate-600">{date(o.validFrom)} – {date(o.validTo)}{o.description ? ` · ${o.description}` : ''}</p>
            </div>
            <Badge value={o.isActive && new Date(o.validTo) > new Date() ? 'ACTIVE' : 'INACTIVE'} />
            <button className="btn btn-secondary btn-sm" onClick={async () => { await api(`/dealer/offers/${o.id}`, { method: 'PATCH', body: { isActive: !o.isActive }, dealer: true }); reload(); }}>{o.isActive ? 'Pause' : 'Activate'}</button>
          </div>
        ))}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title="New offer">
        {edit && (
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              setErr(null);
              try {
                await api('/dealer/offers', { method: 'POST', dealer: true, body: { title: edit.title, description: edit.description || undefined, modelId: edit.modelId || undefined, discount: Number(edit.discount), validFrom: new Date(edit.validFrom).toISOString(), validTo: new Date(edit.validTo + 'T23:59:59').toISOString(), isActive: true } });
                setEdit(null);
                reload();
              } catch (x) {
                setErr(errorMessage(x));
              }
            }}
          >
            <Field label="Model"><select className="input" value={edit.modelId} onChange={(e) => setEdit({ ...edit, modelId: e.target.value })}><option value="">All models</option>{models.map((m) => <option key={m.id} value={m.id}>{m.brand.name} {m.name}</option>)}</select></Field>
            <Field label="Title"><input className="input" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} required minLength={3} /></Field>
            <Field label="Description"><input className="input" value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
            <Field label="Discount (₹)"><input className="input" type="number" value={edit.discount} onChange={(e) => setEdit({ ...edit, discount: e.target.value })} required /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="From"><input className="input" type="date" value={edit.validFrom} onChange={(e) => setEdit({ ...edit, validFrom: e.target.value })} /></Field>
              <Field label="To"><input className="input" type="date" value={edit.validTo} onChange={(e) => setEdit({ ...edit, validTo: e.target.value })} /></Field>
            </div>
            <ErrorNote error={err} />
            <button className="btn btn-primary w-full">Publish offer</button>
          </form>
        )}
      </Modal>
    </div>
  );
}
