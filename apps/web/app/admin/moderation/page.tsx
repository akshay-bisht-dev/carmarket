'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { dateTime, titleCase } from '@/lib/format';
import { ErrorNote, Loading } from '@/components/ui';
import { DataTable, PageHead, ReasonButton, qp } from '@/components/admin/kit';
import { Stars } from '@/components/model-tools';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminModeration() {
  const [tab, setTab] = useState<'reviews' | 'reports'>(qp('tab') === 'reports' ? 'reports' : 'reviews');
  return (
    <div>
      <PageHead title="Moderation" sub="Customer reviews are published after moderation. Reported content is triaged here.">
        <div className="flex rounded-lg border border-slate-200 p-0.5">
          {(['reviews', 'reports'] as const).map((t) => <button key={t} className={`rounded-md px-3 py-1.5 text-sm capitalize ${tab === t ? 'bg-brand-50 font-semibold text-brand-700' : 'text-slate-600'}`} onClick={() => setTab(t)}>{t}</button>)}
        </div>
      </PageHead>
      {tab === 'reviews' ? <Reviews /> : <Reports />}
    </div>
  );
}

function Moderate({ id, kind, onDone }: { id: string; kind: 'MODEL' | 'DEALER'; onDone: () => void }) {
  const { busy, error, run } = useAction();
  const go = (status: 'PUBLISHED' | 'REJECTED') => async () => {
    const ok = await run(() => api(`/admin/reviews/${id}/moderate`, { method: 'POST', body: { kind, status } }));
    if (ok !== undefined) onDone();
  };
  return (
    <span className="inline-flex gap-2">
      <button className="btn btn-secondary" disabled={busy} onClick={go('PUBLISHED')}>Publish</button>
      <button className="btn btn-ghost" disabled={busy} onClick={go('REJECTED')}>Reject</button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </span>
  );
}

function Reviews() {
  const { data, error, loading, reload } = useApi<{ models: any[]; dealers: any[] }>('/admin/reviews?status=PENDING');
  if (loading && !data) return <Loading />;
  const body = (r: any) => <div className="max-w-xl"><Stars n={r.rating} /> <strong>{r.title}</strong><p className="text-sm text-slate-600">{r.body}</p></div>;
  return (
    <>
      <ErrorNote error={error} />
      <h2 className="mb-2 text-lg font-semibold">Model reviews</h2>
      <DataTable rows={data?.models} empty="No model reviews waiting" cols={[
        ['Model', (r) => `${r.model?.brand?.name} ${r.model?.name}`],
        ['Review', body],
        ['By', (r) => <>{r.user?.name}<p className="muted text-xs">{titleCase(r.ownership ?? '')} · {dateTime(r.createdAt)}</p></>],
        ['', (r) => <Moderate id={r.id} kind="MODEL" onDone={reload} />, 'text-right'],
      ]} />
      <h2 className="mb-2 mt-8 text-lg font-semibold">Dealer reviews</h2>
      <DataTable rows={data?.dealers} empty="No dealer reviews waiting" cols={[
        ['Dealer', (r) => r.dealer?.displayName],
        ['Review', body],
        ['By', (r) => <>{r.user?.name}<p className="muted text-xs">{dateTime(r.createdAt)}</p></>],
        ['', (r) => <Moderate id={r.id} kind="DEALER" onDone={reload} />, 'text-right'],
      ]} />
    </>
  );
}

const TARGET_LINK: Record<string, (id: string) => string> = {
  LISTING: (id) => `/admin/listings/${id}`,
  DEALER: (id) => `/admin/dealers/${id}`,
  USER: (id) => `/admin/users/${id}`,
  REVIEW: () => '/admin/moderation',
};

function Reports() {
  const [status, setStatus] = useState('OPEN');
  const { data, error, loading, reload } = useApi<any[]>(`/admin/reports?status=${status}`);
  return (
    <>
      <select className="input mb-3 w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="OPEN">Open</option><option value="ACTIONED">Actioned</option><option value="DISMISSED">Dismissed</option>
      </select>
      <ErrorNote error={error} />
      {loading && !data ? <Loading /> : (
        <DataTable rows={data} empty="No reports" cols={[
          ['Target', (r) => <Link className="text-brand-700" href={TARGET_LINK[r.targetType]?.(r.targetId) ?? '#'}>{titleCase(r.targetType)}</Link>],
          ['Reason', (r) => <><strong>{titleCase(r.reason)}</strong>{r.details && <p className="muted text-xs">{r.details}</p>}</>],
          ['Reporter', (r) => r.reporter?.name],
          ['Filed', (r) => dateTime(r.createdAt)],
          ['', (r) => r.status === 'OPEN' ? (
            <span className="inline-flex gap-2">
              <ReasonButton label="Action" title="Mark as actioned" path={`/admin/reports/${r.id}/resolve`} field="resolution" extra={{ action: 'ACTIONED' }} hint="Take the action (e.g. deactivate the listing) separately, then record what you did." onDone={reload} />
              <ReasonButton label="Dismiss" className="btn btn-ghost" path={`/admin/reports/${r.id}/resolve`} field="resolution" extra={{ action: 'DISMISSED' }} onDone={reload} />
            </span>
          ) : <span className="muted text-xs">{r.resolution}</span>, 'text-right'],
        ]} />
      )}
    </>
  );
}
