'use client';

import { useState } from 'react';
import Link from 'next/link';
import { dateTime } from '@/lib/format';
import { ErrorNote, Loading, Modal } from '@/components/ui';
import { DataTable, PageHead, qp, usePaged } from '@/components/admin/kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminAudit() {
  const [entityType, setEntityType] = useState(qp('entityType'));
  const [entityId] = useState(qp('entityId'));
  const [actorId] = useState(qp('actorId'));
  const [action, setAction] = useState('');
  const [show, setShow] = useState<any>(null);
  const { data, error, loading, pager } = usePaged<any>('/admin/audit', { entityType, entityId, actorId, action });
  return (
    <div>
      <PageHead title="Audit log" sub="Append-only record of privileged and financial actions">
        <input className="input w-40" placeholder="Entity (e.g. Dealer)" value={entityType} onChange={(e) => setEntityType(e.target.value)} />
        <input className="input w-48" placeholder="Action (e.g. listing.approve)" value={action} onChange={(e) => setAction(e.target.value)} />
        {(entityId || actorId) && <Link className="btn btn-ghost" href="/admin/audit" onClick={() => setTimeout(() => window.location.reload(), 0)}>Clear filters</Link>}
      </PageHead>
      <ErrorNote error={error} />
      {loading && !data ? <Loading /> : (
        <DataTable rows={data?.items} empty="No entries" cols={[
          ['When', (a) => dateTime(a.createdAt)],
          ['Action', (a) => <span className="font-mono text-xs">{a.action}</span>],
          ['Entity', (a) => <span className="text-xs">{a.entityType} <span className="muted font-mono">{a.entityId?.slice(0, 8)}</span></span>],
          ['Actor', (a) => (a.actorId ? <Link className="text-brand-700" href={`/admin/users/${a.actorId}`}>{a.actor?.name ?? a.actorId.slice(0, 8)}</Link> : 'System')],
          ['IP', (a) => <span className="font-mono text-xs">{a.ip ?? '—'}</span>],
          ['', (a) => (a.before || a.after ? <button className="btn btn-ghost" onClick={() => setShow(a)}>Changes</button> : null), 'text-right'],
        ]} />
      )}
      {pager}
      <Modal open={!!show} onClose={() => setShow(null)} title={show?.action ?? ''} wide>
        {show && (
          <div className="grid gap-3 md:grid-cols-2">
            {(['before', 'after'] as const).map((k) => (
              <div key={k}>
                <p className="mb-1 text-xs font-semibold uppercase text-slate-500">{k}</p>
                <pre className="max-h-96 overflow-auto rounded-lg bg-slate-50 p-3 text-xs">{show[k] ? JSON.stringify(show[k], null, 2) : '—'}</pre>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
