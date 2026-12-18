'use client';

import { useApi } from '@/lib/hooks';
import { Badge, ErrorNote } from '@/components/ui';
import { CrudSection, PageHead } from '@/components/admin/kit';
import type { FieldSpec } from '@/components/admin/spec-form';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function AdminRoles() {
  const perms = useApi<any[]>('/admin/permissions');
  const permOpts = (perms.data ?? []).map((p) => ({ value: p.key, label: p.key }));
  const spec: FieldSpec[] = [
    { name: 'name', label: 'Name', required: true },
    { name: 'description', label: 'Description' },
    { name: 'privileged', label: 'Privileged (requires two-factor sign-in)', type: 'checkbox' },
    { name: 'permissions', label: 'Permissions', type: 'multiselect', options: permOpts },
  ];
  return (
    <div>
      <PageHead title="Roles & permissions" sub="System roles can be edited but not renamed. Custom roles let you grant a precise set of permissions." />
      <ErrorNote error={perms.error} />
      <CrudSection<any>
        title="Roles"
        listPath="/admin/roles"
        createPath="/admin/roles"
        updatePath={(r) => `/admin/roles/${r.id}`}
        createSpec={[{ name: 'key', label: 'Key (e.g. CATALOG_EDITOR)', required: true, hint: 'Capital letters and underscores' }, ...spec]}
        spec={spec}
        cols={[
          ['Role', (r) => <><strong>{r.name}</strong> <span className="muted font-mono text-xs">{r.key}</span>{r.description && <p className="muted text-xs">{r.description}</p>}</>],
          ['Type', (r) => <>{r.isSystem ? <Badge value="SYSTEM" /> : <Badge value="CUSTOM" />} {r.privileged && <Badge value="PRIVILEGED" />}</>],
          ['Permissions', (r) => <span className="text-xs">{r.permissions.length ? r.permissions.join(', ') : '—'}</span>],
          ['Users', (r) => r.userCount ?? 0, 'text-right'],
        ]}
      />
    </div>
  );
}
