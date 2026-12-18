'use client';

import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useDealer } from '@/components/dealer-context';
import { useDealerApi } from '@/lib/hooks';
import { dateTime } from '@/lib/format';
import { ErrorNote, Field, Modal } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
const PERMS = ['profile.write', 'branches.manage', 'staff.manage', 'inventory.read', 'inventory.write', 'leads.read', 'leads.write', 'offers.write', 'billing.manage', 'reviews.reply'];

export default function Staff() {
  const { dealerId } = useDealer();
  const { data, reload } = useDealerApi<any[]>('/dealer/staff', dealerId);
  const branches = useDealerApi<any[]>('/dealer/branches', dealerId);
  const [edit, setEdit] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    setErr(null);
    try {
      const base = { role: edit.role, branchId: edit.branchId || null, permissions: edit.permissions };
      if (edit.id) await api(`/dealer/staff/${edit.id}`, { method: 'PATCH', body: base, dealer: true });
      else await api('/dealer/staff', { method: 'POST', body: { ...base, name: edit.name, phone: edit.phone || undefined, email: edit.email || undefined }, dealer: true });
      setEdit(null);
      reload();
    } catch (e) {
      setErr(errorMessage(e));
    }
  };
  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="h1">Staff</h1>
        <button className="btn btn-primary" onClick={() => setEdit({ name: '', phone: '', email: '', role: 'SALES', branchId: '', permissions: [] })}>Add staff</button>
      </div>
      <p className="muted mb-4">Owners have full access. Managers have everything except billing and staff unless granted. Sales staff see leads and inventory — optionally limited to one branch.</p>
      <ErrorNote error={!edit ? err : null} />
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Name</th><th>Role</th><th>Branch</th><th>Extra permissions</th><th>Last login</th><th /></tr></thead>
          <tbody>
            {data?.map((m) => (
              <tr key={m.id} className={m.isActive ? '' : 'opacity-50'}>
                <td>{m.user.name}<span className="block text-xs text-slate-500">{m.user.email ?? m.user.phone}</span></td>
                <td>{m.role.toLowerCase()}</td>
                <td>{m.branch?.name ?? 'All'}</td>
                <td className="text-xs">{m.permissions.join(', ') || '—'}</td>
                <td className="text-xs">{dateTime(m.user.lastLoginAt)}</td>
                <td className="whitespace-nowrap">
                  {m.role !== 'OWNER' && (
                    <>
                      <button className="text-brand-700" onClick={() => setEdit({ ...m, branchId: m.branchId ?? '' })}>Edit</button>
                      <button className="ml-3 text-red-700" onClick={async () => { if (confirm(`Remove ${m.user.name}?`)) { await api(`/dealer/staff/${m.id}`, { method: 'DELETE', dealer: true }).catch((e) => setErr(errorMessage(e))); reload(); } }}>Remove</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit staff member' : 'Add staff member'}>
        {edit && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
            {!edit.id && (
              <>
                <Field label="Name"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required /></Field>
                <Field label="Mobile" hint="They sign in with an OTP on this number"><input className="input" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
                <Field label="Email (optional)"><input className="input" type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
              </>
            )}
            <Field label="Role"><select className="input" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}><option value="MANAGER">Manager</option><option value="SALES">Sales</option></select></Field>
            <Field label="Branch"><select className="input" value={edit.branchId} onChange={(e) => setEdit({ ...edit, branchId: e.target.value })}><option value="">All branches</option>{branches.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
            <fieldset>
              <legend className="label">Extra permissions</legend>
              <div className="grid grid-cols-2 gap-1 text-sm">
                {PERMS.map((p) => (
                  <label key={p} className="flex items-center gap-2">
                    <input type="checkbox" checked={edit.permissions.includes(p)} onChange={(e) => setEdit({ ...edit, permissions: e.target.checked ? [...edit.permissions, p] : edit.permissions.filter((x: string) => x !== p) })} /> {p}
                  </label>
                ))}
              </div>
            </fieldset>
            <ErrorNote error={err} />
            <button className="btn btn-primary w-full">Save</button>
          </form>
        )}
      </Modal>
    </div>
  );
}
