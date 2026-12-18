'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { dateTime, titleCase } from '@/lib/format';
import { ErrorNote, Loading, Modal } from '@/components/ui';
import { DataTable, PageHead } from '@/components/admin/kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminDisputes() {
  const [status, setStatus] = useState<'OPEN' | 'APPROVED' | 'REJECTED'>('OPEN');
  const { data, error, loading, reload } = useApi<any[]>(`/admin/disputes?status=${status}`);
  return (
    <div>
      <PageHead title="Lead disputes" sub="Dealers can dispute invalid leads. Approving refunds the lead credits.">
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="OPEN">Open</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option>
        </select>
      </PageHead>
      <ErrorNote error={error} />
      {loading && !data ? <Loading /> : (
        <DataTable
          rows={data}
          empty="No disputes"
          cols={[
            ['Dealer', (d) => d.dealer?.displayName],
            ['Lead', (d) => <Link className="text-brand-700" href={`/admin/leads/${d.leadId}`}>{d.lead?.name} · {titleCase(d.lead?.type ?? '')}</Link>],
            ['Reason', (d) => <><strong>{titleCase(d.reason)}</strong>{d.details && <p className="muted text-xs">{d.details}</p>}</>],
            ['Credits', (d) => d.refundCredits, 'text-right'],
            ['Raised', (d) => dateTime(d.createdAt)],
            ['', (d) => (d.status === 'OPEN' ? <Resolve id={d.id} onDone={reload} /> : <span className="muted text-xs">{d.resolution}</span>), 'text-right'],
          ]}
        />
      )}
    </div>
  );
}

function Resolve({ id, onDone }: { id: string; onDone: () => void }) {
  const [approve, setApprove] = useState<boolean | null>(null);
  const [resolution, setResolution] = useState('');
  const { busy, error, run } = useAction();
  return (
    <>
      <span className="inline-flex gap-2">
        <button className="btn btn-secondary" onClick={() => setApprove(true)}>Approve</button>
        <button className="btn btn-ghost" onClick={() => setApprove(false)}>Reject</button>
      </span>
      <Modal open={approve !== null} onClose={() => setApprove(null)} title={approve ? 'Approve dispute and refund credits' : 'Reject dispute'}>
        <form className="space-y-3" onSubmit={async (e) => {
          e.preventDefault();
          const ok = await run(() => api(`/admin/disputes/${id}/resolve`, { method: 'POST', body: { approve, resolution } }));
          if (ok !== undefined) { setApprove(null); onDone(); }
        }}>
          <textarea className="input" rows={3} minLength={3} required placeholder="Resolution shared with the dealer" value={resolution} onChange={(e) => setResolution(e.target.value)} />
          <ErrorNote error={error} />
          <button className="btn btn-primary" disabled={busy}>Confirm</button>
        </form>
      </Modal>
    </>
  );
}
