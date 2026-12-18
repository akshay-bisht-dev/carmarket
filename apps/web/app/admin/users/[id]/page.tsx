'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAction, useApi } from '@/lib/hooks';
import { useApp } from '@/components/providers';
import { dateTime, titleCase } from '@/lib/format';
import { Badge, ErrorNote, Loading, Notice, Stat } from '@/components/ui';
import { ActButton, DataTable, PageHead, ReasonButton } from '@/components/admin/kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminUser({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useApp();
  const { data: u, error, loading, reload } = useApi<any>(`/admin/users/${id}`);
  if (loading && !u) return <Loading />;
  if (!u) return <ErrorNote error={error} />;
  const base = `/admin/users/${id}`;
  return (
    <div>
      <p className="mb-2 text-sm"><Link href="/admin/users" className="text-brand-700">← Users</Link></p>
      <PageHead title={u.name} sub={<>{u.email ?? 'no email'} · {u.phone ?? 'no phone'}</>}>
        <Badge value={u.status} />
        {can('users.write') && u.status === 'ACTIVE' && <ReasonButton label="Suspend" className="btn btn-danger" path={`${base}/status`} method="PATCH" extra={{ status: 'SUSPENDED' }} hint="Suspended users are signed out everywhere and cannot sign in." onDone={reload} />}
        {can('users.write') && u.status === 'SUSPENDED' && <ReasonButton label="Reactivate" path={`${base}/status`} method="PATCH" extra={{ status: 'ACTIVE' }} onDone={reload} />}
        {can('users.write') && <ActButton label="Sign out all sessions" path={`${base}/revoke-sessions`} confirmText="Revoke all of this user's sessions?" onDone={reload} />}
      </PageHead>
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Listings" value={u._count?.listings ?? 0} />
        <Stat label="Leads" value={u._count?.leads ?? 0} />
        <Stat label="Tickets" value={u._count?.tickets ?? 0} />
        <Stat label="Reports filed" value={u._count?.reports ?? 0} />
      </div>
      <section className="card mt-6 p-4 text-sm">
        <dl className="grid grid-cols-[10rem_1fr] gap-y-1">
          <dt className="muted">Phone verified</dt><dd>{dateTime(u.phoneVerifiedAt)}</dd>
          <dt className="muted">Email verified</dt><dd>{dateTime(u.emailVerifiedAt)}</dd>
          <dt className="muted">Two-factor</dt><dd>{u.mfaEnabled ? 'Enabled' : 'Not enabled'}</dd>
          <dt className="muted">Language</dt><dd>{u.locale === 'hi' ? 'Hindi' : 'English'}</dd>
          <dt className="muted">Last login</dt><dd>{dateTime(u.lastLoginAt)}</dd>
          <dt className="muted">Joined</dt><dd>{dateTime(u.createdAt)}</dd>
        </dl>
      </section>
      {can('roles.manage') && <RoleEditor id={id} current={u.roles.map((r: any) => r.role.key)} onDone={reload} />}
      <h2 className="mb-2 mt-8 text-lg font-semibold">Dealer memberships</h2>
      <DataTable
        rows={u.dealerMemberships}
        empty="Not a member of any dealership"
        cols={[
          ['Dealer', (m: any) => <Link className="text-brand-700" href={`/admin/dealers/${m.dealerId}`}>{m.dealer?.displayName}</Link>],
          ['Role', (m: any) => titleCase(m.role)],
          ['Active', (m: any) => (m.isActive ? 'Yes' : 'No')],
        ]}
      />
      <p className="mt-6 text-sm"><Link className="text-brand-700" href={`/admin/audit?actorId=${id}`}>Actions by this user →</Link> · <Link className="text-brand-700" href={`/admin/audit?entityType=User&entityId=${id}`}>Changes to this user →</Link></p>
    </div>
  );
}

function RoleEditor({ id, current, onDone }: { id: string; current: string[]; onDone: () => void }) {
  const roles = useApi<any[]>('/admin/roles');
  const [sel, setSel] = useState<string[]>(current);
  const [saved, setSaved] = useState(false);
  const { busy, error, run } = useAction();
  useEffect(() => setSel(current), [current.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = sel.slice().sort().join() !== current.slice().sort().join();
  return (
    <section className="mt-8">
      <h2 className="mb-2 text-lg font-semibold">Roles</h2>
      <div className="flex flex-wrap gap-2">
        {roles.data?.map((r) => {
          const on = sel.includes(r.key);
          return (
            <button key={r.key} type="button" className={`chip ${on ? 'chip-on' : ''}`} title={r.description ?? ''} onClick={() => { setSaved(false); setSel(on ? sel.filter((k) => k !== r.key) : [...sel, r.key]); }}>
              {r.name}{r.privileged ? ' · privileged' : ''}
            </button>
          );
        })}
      </div>
      <ErrorNote error={error} />
      {saved && <Notice tone="success">Roles updated. The user's existing sessions pick this up on next refresh.</Notice>}
      <button className="btn btn-primary mt-3" disabled={!dirty || busy} onClick={async () => {
        const ok = await run(() => api(`/admin/users/${id}/roles`, { method: 'PUT', body: { roles: sel } }));
        if (ok !== undefined) { setSaved(true); onDone(); }
      }}>Save roles</button>
    </section>
  );
}
