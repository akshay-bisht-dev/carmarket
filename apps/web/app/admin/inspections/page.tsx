'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { dateTime } from '@/lib/format';
import { Badge, ErrorNote, Loading, Modal } from '@/components/ui';
import { DataTable, FilterSelect, PageHead } from '@/components/admin/kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
const SECTIONS: Record<string, string[]> = {
  Exterior: ['Body panels', 'Paint', 'Glass', 'Lights', 'Tyres'],
  Interior: ['Seats', 'Dashboard', 'Air conditioning', 'Infotainment'],
  'Engine & transmission': ['Engine start', 'Oil leaks', 'Clutch / gearbox', 'Exhaust smoke'],
  'Suspension & brakes': ['Suspension', 'Steering', 'Brakes'],
  Documents: ['RC matches vehicle', 'Insurance', 'Service history'],
};

export default function AdminInspections() {
  const [status, setStatus] = useState('');
  const { data, error, loading, reload } = useApi<any[]>(`/admin/inspections${status ? `?status=${status}` : ''}`);
  const partners = useApi<any[]>('/admin/partners');
  const { run, error: actErr } = useAction();
  const [reportFor, setReportFor] = useState<any>(null);
  const patch = (id: string, body: Record<string, unknown>) => run(() => api(`/admin/inspections/${id}`, { method: 'PATCH', body })).then(reload);
  return (
    <div>
      <PageHead title="Inspections" sub="Schedule bookings, assign inspection partners and publish digital reports">
        <FilterSelect label="Statuses" value={status} onChange={setStatus} options={['REQUESTED', 'SCHEDULED', 'COMPLETED', 'CANCELLED']} />
      </PageHead>
      <ErrorNote error={error ?? actErr} />
      {loading && !data ? <Loading /> : (
        <DataTable rows={data} empty="No inspection bookings" cols={[
          ['Vehicle', (b) => <Link className="text-brand-700" href={`/cars/${b.listing?.slug}`}>{b.listing?.title}</Link>],
          ['Customer', (b) => <>{b.customer?.name}<p className="muted text-xs">{b.customer?.phone}</p></>],
          ['Slot', (b) => <input type="datetime-local" className="input w-auto" defaultValue={new Date(new Date(b.slotAt).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)} onBlur={(e) => e.target.value && patch(b.id, { slotAt: new Date(e.target.value).toISOString() })} />],
          ['Address', (b) => <span className="text-xs">{b.address}</span>],
          ['Partner', (b) => (
            <select className="input w-auto" value={b.partnerId ?? ''} onChange={(e) => e.target.value && patch(b.id, { partnerId: e.target.value })}>
              <option value="">—</option>
              {(partners.data ?? []).filter((p) => p.type === 'INSPECTION').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )],
          ['Status', (b) => (
            <select className="input w-auto" value={b.status} onChange={(e) => patch(b.id, { status: e.target.value })}>
              {['REQUESTED', 'SCHEDULED', 'COMPLETED', 'CANCELLED'].map((s) => <option key={s} value={s}>{s.toLowerCase()}</option>)}
            </select>
          )],
          ['Report', (b) => (b.report ? <Badge value={b.report.isPublished ? 'PUBLISHED' : 'DRAFT'} /> : b.status !== 'CANCELLED' ? <button className="btn btn-secondary" onClick={() => setReportFor(b)}>Write report</button> : '—')],
        ]} />
      )}
      <Modal open={!!reportFor} onClose={() => setReportFor(null)} title={`Inspection report — ${reportFor?.listing?.title ?? ''}`} wide>
        {reportFor && <ReportForm id={reportFor.id} onDone={() => { setReportFor(null); reload(); }} />}
      </Modal>
    </div>
  );
}

function ReportForm({ id, onDone }: { id: string; onDone: () => void }) {
  const [inspectorName, setName] = useState('');
  const [summary, setSummary] = useState('');
  const [photos, setPhotos] = useState('');
  const [publish, setPublish] = useState(true);
  const [rows, setRows] = useState(() => Object.entries(SECTIONS).flatMap(([section, items]) => items.map((item) => ({ section, item, condition: 'GOOD', note: '' }))));
  const { busy, error, run } = useAction();
  const score = Math.round((rows.reduce((a, r) => a + (r.condition === 'GOOD' ? 1 : r.condition === 'FAIR' ? 0.6 : 0.2), 0) / rows.length) * 100);
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      const ok = await run(() => api(`/admin/inspections/${id}/report`, { method: 'POST', body: {
        inspectorName, overallScore: score, summary, isPublished: publish,
        photos: photos.split('\n').map((s) => s.trim()).filter(Boolean),
        checklist: rows.map(({ note, ...r }) => ({ ...r, ...(note ? { note } : {}) })),
      } }));
      if (ok !== undefined) onDone();
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <input className="input" required placeholder="Inspector name" value={inspectorName} onChange={(e) => setName(e.target.value)} />
        <p className="self-center text-sm">Overall score: <strong>{score}/100</strong> <span className="muted">(from checklist)</span></p>
      </div>
      <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200">
        <table className="table">
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.section}-${r.item}`}>
                <td className="text-xs text-slate-500">{r.section}</td>
                <td className="text-sm">{r.item}</td>
                <td>
                  <select className="input w-auto" value={r.condition} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, condition: e.target.value } : x)))}>
                    <option value="GOOD">Good</option><option value="FAIR">Fair</option><option value="POOR">Poor</option>
                  </select>
                </td>
                <td><input className="input" placeholder="Note" value={r.note} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <textarea className="input" rows={3} minLength={10} required placeholder="Summary for the buyer" value={summary} onChange={(e) => setSummary(e.target.value)} />
      <textarea className="input" rows={2} placeholder="Photo URLs, one per line (optional)" value={photos} onChange={(e) => setPhotos(e.target.value)} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} /> Publish on the listing page</label>
      <ErrorNote error={error} />
      <button className="btn btn-primary" disabled={busy}>Save report</button>
    </form>
  );
}
