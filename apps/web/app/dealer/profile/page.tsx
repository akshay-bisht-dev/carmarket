'use client';

import { useEffect, useState } from 'react';
import { FileText, Upload } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useDealer } from '@/components/dealer-context';
import { useDealerApi } from '@/lib/hooks';
import { date } from '@/lib/format';
import { Badge, ErrorNote, Field, Loading, Notice } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function DealerProfile() {
  const { dealerId } = useDealer();
  const { data, loading, reload } = useDealerApi<any>('/dealer/profile', dealerId);
  const [f, setF] = useState<any>(null);
  const [docType, setDocType] = useState('GST_CERTIFICATE');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [welcome, setWelcome] = useState(false);
  useEffect(() => setWelcome(new URLSearchParams(location.search).has('welcome')), []);
  useEffect(() => {
    if (data) setF({ displayName: data.displayName, phone: data.phone, whatsapp: data.whatsapp ?? '', email: data.email ?? '', website: data.website ?? '', description: data.description ?? '', acceptsLeads: data.acceptsLeads });
  }, [data]);
  if (loading || !f) return <Loading />;
  const locked = data.status === 'VERIFIED';
  return (
    <div className="space-y-6">
      <h1 className="h1">Profile & documents</h1>
      {welcome && <Notice tone="success">Dealership registered! Upload your GST certificate and PAN below to start verification.</Notice>}
      {msg && <Notice tone="success">{msg}</Notice>}
      <ErrorNote error={err} />
      <div className="card flex flex-wrap items-center gap-3 p-4 text-sm">
        <Badge value={data.status} />
        <span>{data.legalName}</span>
        {data.gstin && <span className="text-slate-500">GSTIN {data.gstin}</span>}
        {data.verifiedAt && <span className="text-slate-500">Verified {date(data.verifiedAt)}</span>}
        {locked && <span className="text-xs text-slate-500">Legal name, GSTIN and PAN are locked after verification — contact support to change them.</span>}
      </div>
      <form
        className="card grid gap-4 p-5 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr(null);
          try {
            const o = (v: string) => (v ? v : undefined);
            await api('/dealer/profile', { method: 'PATCH', dealer: true, body: { displayName: f.displayName, phone: f.phone, whatsapp: o(f.whatsapp), email: o(f.email), website: f.website || null, description: f.description, acceptsLeads: f.acceptsLeads } });
            setMsg('Profile saved');
            reload();
          } catch (x) {
            setErr(errorMessage(x));
          }
        }}
      >
        <Field label="Display name"><input className="input" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} /></Field>
        <Field label="Phone"><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="WhatsApp"><input className="input" value={f.whatsapp} onChange={(e) => setF({ ...f, whatsapp: e.target.value })} /></Field>
        <Field label="Email"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Website"><input className="input" type="url" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} /></Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={f.acceptsLeads} onChange={(e) => setF({ ...f, acceptsLeads: e.target.checked })} /> Accept new leads</label>
        <div className="sm:col-span-2"><Field label="About"><textarea className="input" rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field></div>
        <div className="sm:col-span-2"><button className="btn btn-primary">Save profile</button></div>
      </form>
      <section className="card space-y-3 p-5">
        <h2 className="h2">Verification documents</h2>
        <p className="muted">Stored privately. Only our verification team can open them.</p>
        <ul className="space-y-2">
          {data.documents?.map((d: any) => (
            <li key={d.id} className="flex flex-wrap items-center gap-2 text-sm"><FileText size={16} /> {d.type.replace(/_/g, ' ').toLowerCase()} — {d.originalName} <Badge value={d.status} />{d.reviewNote && <span className="text-xs text-red-700">{d.reviewNote}</span>}</li>
          ))}
        </ul>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Document type">
            <select className="input" value={docType} onChange={(e) => setDocType(e.target.value)}>
              <option value="GST_CERTIFICATE">GST certificate</option>
              <option value="PAN">PAN card</option>
              <option value="TRADE_LICENCE">Trade licence</option>
              <option value="ADDRESS_PROOF">Address proof</option>
              <option value="ID_PROOF">Owner ID proof</option>
              <option value="OTHER">Other</option>
            </select>
          </Field>
          <label className="btn btn-secondary cursor-pointer">
            <Upload size={16} /> Upload
            <input
              type="file"
              className="sr-only"
              accept="application/pdf,image/jpeg,image/png"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const fd = new FormData();
                fd.append('file', file);
                try {
                  await api(`/dealer/documents?type=${docType}`, { method: 'POST', form: fd, dealer: true });
                  setMsg('Document uploaded');
                  reload();
                } catch (x) {
                  setErr(errorMessage(x));
                }
              }}
            />
          </label>
        </div>
      </section>
    </div>
  );
}
