'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { dateTime } from '@/lib/format';
import { Badge, Empty, Loading, Modal } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function Inspections() {
  const { data, loading } = useApi<any[]>('/inspections/mine');
  const [report, setReport] = useState<any>(null);
  return (
    <div>
      <h1 className="h1 mb-4">Inspections</h1>
      {loading && <Loading />}
      {data?.length === 0 && <Empty title="No inspections booked">Book an inspection from any used car page.</Empty>}
      <ul className="space-y-3">
        {data?.map((b) => (
          <li key={b.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              {b.listing ? <Link href={`/cars/${b.listing.slug}`} className="font-semibold">{b.listing.title}</Link> : <p className="font-semibold">Inspection</p>}
              <p className="text-sm text-slate-600">{dateTime(b.slotAt)} · {b.address}</p>
              {b.partner && <p className="text-xs text-slate-500">Partner: {b.partner.name}</p>}
            </div>
            <div className="flex items-center gap-2">
              <Badge value={b.status} />
              {b.report && <button className="btn btn-secondary btn-sm" onClick={async () => setReport(await api(`/inspections/reports/${b.report.id}`))}>View report</button>}
            </div>
          </li>
        ))}
      </ul>
      <Modal open={!!report} onClose={() => setReport(null)} title="Inspection report" wide>
        {report && (
          <div className="space-y-3">
            <p className="text-3xl font-bold text-green-700">{report.overallScore}/100</p>
            <p>{report.summary}</p>
            <table className="table">
              <thead><tr><th>Section</th><th>Item</th><th>Condition</th><th>Note</th></tr></thead>
              <tbody>{(report.checklist as any[]).map((c, i) => <tr key={i}><td>{c.section}</td><td>{c.item}</td><td>{c.condition}</td><td>{c.note}</td></tr>)}</tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}
