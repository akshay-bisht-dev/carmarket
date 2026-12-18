'use client';

import Link from 'next/link';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { dateTime, titleCase } from '@/lib/format';
import { Badge, ErrorNote, Loading } from '@/components/ui';
import { DataTable, PageHead, ReasonButton } from '@/components/admin/kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminPrivacy() {
  const { data, error, loading, reload } = useApi<any[]>('/admin/privacy-requests');
  const { run, error: dlErr } = useAction();
  const download = async (r: any) => {
    const json = await run(() => api(`/admin/privacy-requests/${r.id}/export`));
    if (!json) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `data-export-${r.userId}.json` });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <div>
      <PageHead title="Privacy requests" sub="Data export, deletion and correction requests under the DPDP Act. Deletion anonymises personal data while keeping financial records that the law requires." />
      <ErrorNote error={error ?? dlErr} />
      {loading && !data ? <Loading /> : (
        <DataTable rows={data} empty="No open requests" cols={[
          ['Received', (r) => dateTime(r.createdAt)],
          ['Type', (r) => <Badge value={r.type} />],
          ['User', (r) => <><Link className="text-brand-700" href={`/admin/users/${r.userId}`}>{r.user?.name}</Link><p className="muted text-xs">{r.user?.email ?? r.user?.phone}</p></>],
          ['Details', (r) => <span className="text-xs">{r.details ?? '—'}</span>],
          ['Status', (r) => <Badge value={r.status} />],
          ['', (r) => (['RECEIVED', 'IN_PROGRESS'].includes(r.status) ? (
            <span className="inline-flex flex-wrap justify-end gap-2">
              {r.type === 'EXPORT' && <button className="btn btn-ghost" onClick={() => download(r)}>Download data</button>}
              <ReasonButton label={r.type === 'DELETE' ? 'Delete & complete' : 'Complete'} className={r.type === 'DELETE' ? 'btn btn-danger' : 'btn btn-secondary'} path={`/admin/privacy-requests/${r.id}/process`} field="resolution" extra={{ action: 'COMPLETE' }} hint={r.type === 'DELETE' ? 'This anonymises the account and signs the user out. It cannot be undone.' : `${titleCase(r.type)} request: note what was done.`} onDone={reload} />
              <ReasonButton label="Reject" className="btn btn-ghost" path={`/admin/privacy-requests/${r.id}/process`} field="resolution" extra={{ action: 'REJECT' }} onDone={reload} />
            </span>
          ) : <span className="muted text-xs">{r.resolution}</span>), 'text-right'],
        ]} />
      )}
    </div>
  );
}
