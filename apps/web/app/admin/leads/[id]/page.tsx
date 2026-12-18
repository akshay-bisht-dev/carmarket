'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { dateTime, titleCase } from '@/lib/format';
import { Badge, ErrorNote, Loading, Modal } from '@/components/ui';
import { ActButton, DataTable, PageHead } from '@/components/admin/kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminLead({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: l, error, loading, reload } = useApi<any>(`/admin/leads/${id}`);
  if (loading && !l) return <Loading />;
  if (!l) return <ErrorNote error={error} />;
  const open = !['WON', 'LOST', 'CLOSED'].includes(l.status);
  return (
    <div>
      <p className="mb-2 text-sm"><Link href="/admin/leads" className="text-brand-700">← Leads</Link></p>
      <PageHead title={`${titleCase(l.type)} from ${l.name}`} sub={<>{l.listing ? <Link className="text-brand-700" href={`/cars/${l.listing.slug}`}>{l.listing.title}</Link> : `${l.model?.brand?.name ?? ''} ${l.model?.name ?? ''}`} · {l.city?.name}</>}>
        <Badge value={l.status} />
        {open && <ActButton label="Auto-assign next dealer" path={`/admin/leads/${id}/auto-assign`} confirmText="Run automatic assignment now? Any active assignment is replaced." onDone={reload} />}
        {open && <AssignOverride id={id} onDone={reload} />}
      </PageHead>
      <section className="card mb-6 p-4 text-sm">
        <dl className="grid grid-cols-[9rem_1fr] gap-y-1">
          <dt className="muted">Phone</dt><dd>{l.phone}</dd>
          <dt className="muted">Email</dt><dd>{l.email ?? '—'}</dd>
          <dt className="muted">Preferred time</dt><dd>{dateTime(l.preferredAt)}</dd>
          <dt className="muted">Source</dt><dd>{l.source ?? '—'}</dd>
          <dt className="muted">Created</dt><dd>{dateTime(l.createdAt)}</dd>
          <dt className="muted">Assignment attempts</dt><dd>{l.assignmentAttempts}</dd>
        </dl>
        {l.message && <p className="mt-3 rounded-lg bg-slate-50 p-3">“{l.message}”</p>}
      </section>
      <h2 className="mb-2 text-lg font-semibold">Assignments</h2>
      <DataTable
        rows={l.assignments}
        empty="Never assigned"
        cols={[
          ['Dealer', (a: any) => <Link className="text-brand-700" href={`/admin/dealers/${a.dealerId}`}>{a.dealer?.displayName ?? a.dealerId}</Link>],
          ['Status', (a: any) => <Badge value={a.status} />],
          ['Reason', (a: any) => a.reason ?? '—'],
          ['Assigned', (a: any) => dateTime(a.assignedAt)],
          ['Respond by', (a: any) => dateTime(a.respondBy)],
          ['Accepted', (a: any) => dateTime(a.acceptedAt)],
          ['Credits', (a: any) => a.creditsCharged, 'text-right'],
        ]}
      />
      <h2 className="mb-2 mt-8 text-lg font-semibold">Activity</h2>
      <DataTable rows={l.activities} cols={[['When', (a: any) => dateTime(a.createdAt)], ['Type', (a: any) => titleCase(a.type)], ['Note', (a: any) => a.note ?? '—']]} />
      {l.disputes?.length > 0 && <>
        <h2 className="mb-2 mt-8 text-lg font-semibold">Disputes</h2>
        <DataTable rows={l.disputes} cols={[['Reason', (d: any) => titleCase(d.reason)], ['Status', (d: any) => <Badge value={d.status} />], ['Resolution', (d: any) => d.resolution ?? '—']]} />
      </>}
    </div>
  );
}

function AssignOverride({ id, onDone }: { id: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const eligible = useApi<any[]>(open ? `/admin/leads/${id}/eligible-dealers` : null);
  const all = useApi<any>(open ? '/admin/dealers?status=VERIFIED&pageSize=100' : null);
  const [dealerId, setDealerId] = useState('');
  const [reason, setReason] = useState('');
  const { busy, error, run } = useAction();
  const eligibleIds = new Set((eligible.data ?? []).map((d) => d.id));
  return (
    <>
      <button className="btn btn-primary" onClick={() => setOpen(true)}>Assign to dealer…</button>
      <Modal open={open} onClose={() => setOpen(false)} title="Admin override assignment">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run(() => api(`/admin/leads/${id}/assign`, { method: 'POST', body: { dealerId, reason } }));
            if (ok !== undefined) { setOpen(false); onDone(); }
          }}
        >
          <p className="muted text-sm">The current assignment (if any) is marked overridden. No lead credits are charged for admin assignments.</p>
          <select className="input" required value={dealerId} onChange={(e) => setDealerId(e.target.value)}>
            <option value="">Choose a verified dealer</option>
            {eligible.data?.length ? <optgroup label="Eligible by routing rules">{eligible.data.map((d) => <option key={d.id} value={d.id}>{d.displayName} — score {d.score}, {d.activeLeads} active</option>)}</optgroup> : null}
            <optgroup label="All verified dealers">{(all.data?.items ?? []).filter((d: any) => !eligibleIds.has(d.id)).map((d: any) => <option key={d.id} value={d.id}>{d.displayName}</option>)}</optgroup>
          </select>
          <textarea className="input" rows={3} minLength={3} required placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
          <ErrorNote error={error ?? eligible.error} />
          <button className="btn btn-primary" disabled={busy}>Assign</button>
        </form>
      </Modal>
    </>
  );
}
