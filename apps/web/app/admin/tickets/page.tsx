'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { useApp } from '@/components/providers';
import { dateTime } from '@/lib/format';
import { Badge, ErrorNote, Loading, Modal } from '@/components/ui';
import { DataTable, FilterSelect, PageHead, usePaged } from '@/components/admin/kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
const STATUSES = ['OPEN', 'IN_PROGRESS', 'WAITING_ON_CUSTOMER', 'RESOLVED', 'CLOSED'];
const PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];

export default function AdminTickets() {
  const [status, setStatus] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, error, loading, pager, reload } = usePaged<any>('/admin/tickets', { status });
  return (
    <div>
      <PageHead title="Support tickets">
        <FilterSelect label="Statuses" value={status} onChange={setStatus} options={STATUSES} />
      </PageHead>
      <ErrorNote error={error} />
      {loading && !data ? <Loading /> : (
        <DataTable rows={data?.items} empty="No tickets" cols={[
          ['Subject', (t) => <button className="text-left font-medium text-brand-700" onClick={() => setOpenId(t.id)}>{t.subject}</button>],
          ['Category', (t) => t.category],
          ['Customer', (t) => <>{t.customer?.name}<p className="muted text-xs">{t.customer?.email ?? t.customer?.phone}</p></>],
          ['Priority', (t) => <Badge value={t.priority} />],
          ['Status', (t) => <Badge value={t.status} />],
          ['Messages', (t) => t._count?.messages ?? 0, 'text-right'],
          ['Updated', (t) => dateTime(t.updatedAt)],
        ]} />
      )}
      {pager}
      <Modal open={!!openId} onClose={() => { setOpenId(null); reload(); }} title="Ticket" wide>
        {openId && <Ticket id={openId} />}
      </Modal>
    </div>
  );
}

function Ticket({ id }: { id: string }) {
  const { me } = useApp();
  const { data: t, error, loading, reload } = useApi<any>(`/support/tickets/${id}`);
  const [reply, setReply] = useState('');
  const act = useAction();
  if (loading && !t) return <Loading />;
  if (!t) return <ErrorNote error={error} />;
  const patch = (body: Record<string, unknown>) => act.run(() => api(`/admin/tickets/${id}`, { method: 'PATCH', body })).then(reload);
  return (
    <div>
      <h3 className="text-lg font-semibold">{t.subject}</h3>
      <p className="muted text-sm">{t.customer?.name} · {t.customer?.email ?? ''} {t.customer?.phone ?? ''}</p>
      <div className="my-3 flex flex-wrap gap-2">
        <select className="input w-auto" value={t.status} onChange={(e) => patch({ status: e.target.value })}>{STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ').toLowerCase()}</option>)}</select>
        <select className="input w-auto" value={t.priority} onChange={(e) => patch({ priority: e.target.value })}>{PRIORITIES.map((s) => <option key={s} value={s}>{s.toLowerCase()} priority</option>)}</select>
        {t.assignedToId !== me?.id && <button className="btn btn-secondary" onClick={() => patch({ assignedToId: me?.id })}>Assign to me</button>}
      </div>
      <ul className="max-h-80 space-y-2 overflow-y-auto">
        {t.messages.map((m: any) => (
          <li key={m.id} className={`rounded-lg p-3 text-sm ${m.isStaff ? 'ml-8 bg-brand-50' : 'mr-8 bg-slate-50'}`}>
            <p className="muted mb-1 text-xs">{m.author?.name}{m.isStaff ? ' (staff)' : ''} · {dateTime(m.createdAt)}</p>
            <p className="whitespace-pre-line">{m.body}</p>
          </li>
        ))}
      </ul>
      {t.status !== 'CLOSED' && (
        <form className="mt-3" onSubmit={async (e) => {
          e.preventDefault();
          const ok = await act.run(() => api(`/support/tickets/${id}/messages`, { method: 'POST', body: { body: reply } }));
          if (ok !== undefined) { setReply(''); reload(); }
        }}>
          <textarea className="input" rows={3} required value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Reply to the customer" />
          <button className="btn btn-primary mt-2" disabled={act.busy}>Send reply</button>
        </form>
      )}
      <ErrorNote error={act.error} />
    </div>
  );
}
