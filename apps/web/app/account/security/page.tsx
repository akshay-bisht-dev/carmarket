'use client';

import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useApp } from '@/components/providers';
import { dateTime } from '@/lib/format';
import { ErrorNote, Field, Notice } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function Security() {
  const { me, reload } = useApp();
  const sessions = useApi<any[]>('/auth/sessions');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [mfa, setMfa] = useState<{ secret: string; qrDataUrl: string } | null>(null);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setErr(null);
    setMsg(null);
    try {
      await fn();
      setMsg(ok);
    } catch (e) {
      setErr(errorMessage(e));
    }
  };
  if (!me) return null;
  return (
    <div className="space-y-6">
      <h1 className="h1">Security</h1>
      {me.privileged && !me.mfaEnabled && <Notice tone="warn">Your role needs two-factor authentication before you can use the admin panel. Set it up below.</Notice>}
      {msg && <Notice tone="success">{msg}</Notice>}
      <ErrorNote error={err} />

      <section className="card space-y-3 p-5">
        <h2 className="h2">Two-factor authentication (authenticator app)</h2>
        {me.mfaEnabled ? (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              act(async () => {
                await api('/auth/mfa/disable', { method: 'POST', body: { code } });
                setCode('');
                await reload();
              }, 'Two-factor authentication disabled');
            }}
          >
            <p className="w-full text-sm text-green-700">Enabled.</p>
            <Field label="Code to disable"><input className="input w-40" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field>
            <button className="btn btn-danger">Disable</button>
          </form>
        ) : mfa ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              act(async () => {
                await api('/auth/mfa/enable', { method: 'POST', body: { code } });
                setMfa(null);
                setCode('');
                await reload();
              }, 'Two-factor authentication is on');
            }}
          >
            <p className="text-sm">Scan this QR code with Google Authenticator, Microsoft Authenticator or any TOTP app, then enter the 6-digit code.</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mfa.qrDataUrl} alt="Authenticator QR code" className="h-44 w-44" />
            <p className="text-xs text-slate-500">Can’t scan? Key: <code className="break-all">{mfa.secret}</code></p>
            <div className="flex gap-2">
              <input className="input w-40" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="Code" required />
              <button className="btn btn-primary">Turn on</button>
            </div>
          </form>
        ) : (
          <button className="btn btn-primary" onClick={() => act(async () => setMfa(await api('/auth/mfa/setup', { method: 'POST' })), 'Scan the QR code to continue')}>Set up</button>
        )}
      </section>

      <form
        className="card grid gap-3 p-5 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          act(async () => {
            await api('/auth/password/change', { method: 'POST', body: { currentPassword: pw.currentPassword || undefined, newPassword: pw.newPassword } });
            setPw({ currentPassword: '', newPassword: '' });
            await reload();
          }, 'Password updated. Other sessions were signed out.');
        }}
      >
        <h2 className="h2 sm:col-span-2">{me.hasPassword ? 'Change password' : 'Set a password'}</h2>
        {me.hasPassword && <Field label="Current password"><input className="input" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} required /></Field>}
        <Field label="New password" hint="At least 8 characters with a letter and a number"><input className="input" type="password" autoComplete="new-password" minLength={8} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} required /></Field>
        <div className="sm:col-span-2"><button className="btn btn-primary">Save password</button></div>
      </form>

      <section className="card p-5">
        <h2 className="h2 mb-3">Active sessions</h2>
        <ul className="divide-y divide-slate-100">
          {sessions.data?.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span><span className="block max-w-md truncate">{s.userAgent ?? 'Unknown device'}</span><span className="text-xs text-slate-500">{s.ip} · last used {dateTime(s.lastUsedAt)}</span></span>
              {s.current ? <span className="text-xs font-semibold text-green-700">This device</span> : <button className="btn btn-ghost btn-sm text-red-700" onClick={() => act(async () => { await api(`/auth/sessions/${s.id}`, { method: 'DELETE' }); sessions.reload(); }, 'Session signed out')}>Sign out</button>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
