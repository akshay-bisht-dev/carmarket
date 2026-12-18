'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { dateTime } from '@/lib/format';
import { Empty, ErrorNote, Loading, Notice, Pager } from '@/components/ui';
import { enablePush } from '@/components/pwa';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function Notifications() {
  const [page, setPage] = useState(1);
  const { data, loading, reload } = useApi<any>(`/notifications?page=${page}`);
  const [pushMsg, setPushMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="h1">Notifications</h1>
        <div className="flex gap-2">
          <button
            className="btn btn-secondary btn-sm"
            onClick={async () => {
              setErr(null);
              try {
                await enablePush((p, o) => api(p, o));
                setPushMsg('Push notifications are on for this device.');
              } catch (e) {
                setErr(e instanceof Error ? e.message : errorMessage(e));
              }
            }}
          >
            Enable push on this device
          </button>
          <button className="btn btn-ghost btn-sm" onClick={async () => { await api('/notifications/read-all', { method: 'POST' }); reload(); }}>Mark all read</button>
        </div>
      </div>
      {pushMsg && <Notice tone="success">{pushMsg}</Notice>}
      <ErrorNote error={err} />
      {loading && <Loading />}
      {data?.items.length === 0 && <Empty title="You're all caught up" />}
      <ul className="mt-3 space-y-2">
        {data?.items.map((n: any) => (
          <li key={n.id} className={`card p-4 ${n.readAt ? '' : 'border-brand-500'}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold">{n.title}</p>
                <p className="text-sm text-slate-700">{n.body}</p>
                <p className="mt-1 text-xs text-slate-500">{dateTime(n.createdAt)} · {n.channel.toLowerCase()}</p>
                {n.data?.url && <Link href={n.data.url} className="text-sm text-brand-700">Open</Link>}
              </div>
              {!n.readAt && <button className="btn btn-ghost btn-sm" onClick={async () => { await api(`/notifications/${n.id}/read`, { method: 'POST' }); reload(); }}>Mark read</button>}
            </div>
          </li>
        ))}
      </ul>
      {data && <Pager page={page} totalPages={data.totalPages} onPage={setPage} />}
    </div>
  );
}
