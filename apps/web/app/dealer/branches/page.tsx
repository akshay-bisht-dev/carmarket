'use client';

import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useDealer } from '@/components/dealer-context';
import { useDealerApi } from '@/lib/hooks';
import { ErrorNote, Field, Modal } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
const EMPTY = { name: '', address: '', cityId: '', pincode: '', phone: '', whatsapp: '', hours: '' };

export default function Branches() {
  const { dealerId } = useDealer();
  const { data, reload } = useDealerApi<any[]>('/dealer/branches', dealerId);
  const [cities, setCities] = useState<Array<{ id: string; name: string }>>([]);
  const [edit, setEdit] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api('/geo/cities').then(setCities).catch(() => undefined);
  }, []);
  const save = async () => {
    setErr(null);
    const o = (v: string) => (v ? v : undefined);
    const body = { name: edit.name, address: edit.address, cityId: edit.cityId, pincode: edit.pincode, phone: o(edit.phone), whatsapp: o(edit.whatsapp), hours: o(edit.hours) };
    try {
      if (edit.id) await api(`/dealer/branches/${edit.id}`, { method: 'PATCH', body, dealer: true });
      else await api('/dealer/branches', { method: 'POST', body, dealer: true });
      setEdit(null);
      reload();
    } catch (e) {
      setErr(errorMessage(e));
    }
  };
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="h1">Branches</h1>
        <button className="btn btn-primary" onClick={() => setEdit({ ...EMPTY })}>Add branch</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {data?.map((b) => (
          <div key={b.id} className={`card p-4 text-sm ${b.isActive ? '' : 'opacity-60'}`}>
            <p className="font-semibold">{b.name}{b.isPrimary && <span className="ml-2 text-xs text-brand-700">Main</span>}{!b.isActive && <span className="ml-2 text-xs text-red-700">inactive</span>}</p>
            <p className="text-slate-600">{b.address}, {b.city?.name} {b.pincode}</p>
            <p className="text-slate-600">{b.phone} · {b.hours}</p>
            <p className="text-xs text-slate-400">Location {b.lat?.toFixed(3)}, {b.lng?.toFixed(3)} (used for lead matching)</p>
            <div className="mt-2 flex gap-2">
              <button className="btn btn-secondary btn-sm" onClick={() => setEdit({ ...EMPTY, ...b, phone: b.phone ?? '', whatsapp: b.whatsapp ?? '', hours: b.hours ?? '' })}>Edit</button>
              {!b.isPrimary && (
                <button className="btn btn-ghost btn-sm" onClick={async () => { await api(`/dealer/branches/${b.id}`, { method: 'PATCH', body: { isActive: !b.isActive }, dealer: true }).catch((e) => setErr(errorMessage(e))); reload(); }}>
                  {b.isActive ? 'Deactivate' : 'Activate'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      <ErrorNote error={!edit ? err : null} />
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit branch' : 'Add branch'}>
        {edit && (
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <Field label="Name"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required /></Field>
            <Field label="City"><select className="input" value={edit.cityId} onChange={(e) => setEdit({ ...edit, cityId: e.target.value })} required><option value="">Select</option>{cities.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <div className="sm:col-span-2"><Field label="Address"><input className="input" value={edit.address} onChange={(e) => setEdit({ ...edit, address: e.target.value })} required minLength={5} /></Field></div>
            <Field label="PIN code"><input className="input" value={edit.pincode} onChange={(e) => setEdit({ ...edit, pincode: e.target.value })} pattern="\d{6}" required /></Field>
            <Field label="Phone"><input className="input" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
            <Field label="WhatsApp"><input className="input" value={edit.whatsapp} onChange={(e) => setEdit({ ...edit, whatsapp: e.target.value })} /></Field>
            <Field label="Hours"><input className="input" value={edit.hours} onChange={(e) => setEdit({ ...edit, hours: e.target.value })} /></Field>
            <div className="sm:col-span-2"><ErrorNote error={err} /><button className="btn btn-primary mt-2 w-full">Save</button></div>
          </form>
        )}
      </Modal>
    </div>
  );
}
