'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useApi } from '@/lib/hooks';
import { date, dateTime } from '@/lib/format';
import { Badge, ErrorNote, Loading } from '@/components/ui';
import { DataTable, FilterSelect, PageHead, qp, usePaged } from '@/components/admin/kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminUsers() {
  const [q, setQ] = useState(qp('q'));
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const roles = useApi<any[]>('/admin/roles');
  const { data, error, loading, pager } = usePaged<any>('/admin/users', { q, role, status });
  return (
    <div>
      <PageHead title="Users" sub="Customers, sellers, dealer staff and marketplace staff">
        <input className="input w-56" placeholder="Name, email or phone…" value={q} onChange={(e) => setQ(e.target.value)} />
        <FilterSelect label="Roles" value={role} onChange={setRole} options={(roles.data ?? []).map((r) => r.key)} />
        <FilterSelect label="Statuses" value={status} onChange={setStatus} options={['ACTIVE', 'SUSPENDED', 'DELETED']} />
      </PageHead>
      <ErrorNote error={error} />
      {loading && !data ? <Loading /> : (
        <DataTable
          rows={data?.items}
          empty="No users match"
          cols={[
            ['Name', (u) => <Link className="font-medium text-brand-700" href={`/admin/users/${u.id}`}>{u.name}</Link>],
            ['Email', (u) => u.email ?? '—'],
            ['Phone', (u) => <>{u.phone ?? '—'} {u.phoneVerifiedAt && <span title="Verified" className="text-emerald-700">✓</span>}</>],
            ['Roles', (u) => u.roles.join(', ')],
            ['MFA', (u) => (u.mfaEnabled ? 'On' : '—')],
            ['Status', (u) => <Badge value={u.status} />],
            ['Last login', (u) => dateTime(u.lastLoginAt)],
            ['Joined', (u) => date(u.createdAt)],
          ]}
        />
      )}
      {pager}
    </div>
  );
}
