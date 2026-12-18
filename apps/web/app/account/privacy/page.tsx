'use client';

import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { dateTime } from '@/lib/format';
import { Badge, ErrorNote, Field, Notice } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
const PURPOSES: Array<[string, string]> = [
  ['MARKETING_EMAIL', 'Offers and updates by email'],
  ['MARKETING_SMS', 'Offers by SMS'],
  ['MARKETING_WHATSAPP', 'Offers on WhatsApp'],
  ['PARTNER_SHARING', 'Share my details with finance/insurance partners when I ask for a quote'],
];

export default function Privacy() {
  const consents = useApi<Array<{ purpose: string; granted: boolean; at: string }>>('/privacy/consents');
  const requests = useApi<any[]>('/privacy/requests');
  const [type, setType] = useState('DELETE');
  const [details, setDetails] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const current = (p: string) => consents.data?.find((c) => c.purpose === p)?.granted ?? false;
  return (
    <div className="space-y-6">
      <h1 className="h1">Privacy & data</h1>
      {msg && <Notice tone="success">{msg}</Notice>}
      <ErrorNote error={err} />
      <section className="card space-y-3 p-5">
        <h2 className="h2">Consents</h2>
        <p className="muted">Transactional messages about your enquiries and account are always sent. You control marketing.</p>
        {PURPOSES.map(([p, label]) => (
          <label key={p} className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={current(p)}
              onChange={async (e) => {
                await api('/privacy/consents', { method: 'POST', body: { purpose: p, granted: e.target.checked } });
                consents.reload();
              }}
            />
            {label}
          </label>
        ))}
      </section>
      <section className="card space-y-3 p-5">
        <h2 className="h2">Download my data</h2>
        <p className="muted">A JSON file with your profile, enquiries, listings, favourites, reviews and consents.</p>
        <a className="btn btn-secondary" href="/api/v1/privacy/export" download="carmarket-my-data.json">Download</a>
      </section>
      <form
        className="card space-y-3 p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr(null);
          try {
            await api('/privacy/requests', { method: 'POST', body: { type, details: details || undefined } });
            setMsg('Request received. We will respond within 30 days, as required by the DPDP Act.');
            setDetails('');
            requests.reload();
          } catch (x) {
            setErr(errorMessage(x));
          }
        }}
      >
        <h2 className="h2">Data requests</h2>
        <Field label="Request">
          <select className="input" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="DELETE">Delete my account and personal data</option>
            <option value="CORRECT">Correct my data</option>
            <option value="EXPORT">Export my data (manual)</option>
          </select>
        </Field>
        <Field label="Details (optional)"><textarea className="input" rows={3} value={details} onChange={(e) => setDetails(e.target.value)} /></Field>
        <button className="btn btn-primary">Submit request</button>
        <ul className="divide-y divide-slate-100 text-sm">
          {requests.data?.map((r) => <li key={r.id} className="flex justify-between py-2"><span>{r.type.toLowerCase()} · {dateTime(r.createdAt)}</span><Badge value={r.status} /></li>)}
        </ul>
      </form>
    </div>
  );
}
