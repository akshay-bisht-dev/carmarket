'use client';

import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useApp } from './providers';
import { ErrorNote } from './ui';

/** Inline mobile verification (business rule 8: required before enquiries). */
export function PhoneVerify({ onDone }: { onDone?: () => void }) {
  const { me, reload, t } = useApp();
  const [phone, setPhone] = useState(me?.phone ?? '');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">{t('listing.verifyPhone')}</p>
      {!sent ? (
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr(null);
            try {
              const r = await api<{ devCode?: string }>('/auth/phone/request', { method: 'POST', body: { phone } });
              setDevCode(r?.devCode ?? null);
              setSent(true);
            } catch (x) {
              setErr(errorMessage(x));
            } finally {
              setBusy(false);
            }
          }}
        >
          <input className="input" type="tel" inputMode="tel" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label={t('auth.mobile')} required />
          <button className="btn btn-primary shrink-0" disabled={busy}>{t('auth.sendOtp')}</button>
        </form>
      ) : (
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr(null);
            try {
              await api('/auth/phone/verify', { method: 'POST', body: { phone, code } });
              await reload();
              onDone?.();
            } catch (x) {
              setErr(errorMessage(x));
            } finally {
              setBusy(false);
            }
          }}
        >
          <input className="input tracking-widest" inputMode="numeric" maxLength={6} placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label={t('auth.otp')} required />
          <button className="btn btn-primary shrink-0" disabled={busy || code.length !== 6}>{t('auth.verify')}</button>
        </form>
      )}
      {devCode && <p className="text-xs text-slate-500">Development mode code: <code>{devCode}</code></p>}
      <ErrorNote error={err} />
    </div>
  );
}
