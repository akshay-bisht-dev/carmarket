'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/components/providers';
import { ErrorNote, Field } from '@/components/ui';

export default function RegisterPage() {
  const { t, reload } = useApp();
  const router = useRouter();
  const [f, setF] = useState({ name: '', email: '', password: '', acceptTerms: false, marketingConsent: false, referralCode: '' });
  const [next, setNext] = useState('/');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const sp = new URLSearchParams(location.search);
    const n = sp.get('next');
    if (n?.startsWith('/') && !n.startsWith('//')) setNext(n);
    if (sp.get('ref')) setF((x) => ({ ...x, referralCode: sp.get('ref')! }));
  }, []);
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <form
        className="card space-y-4 p-6 sm:p-8"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr(null);
          try {
            await api('/auth/register', { method: 'POST', body: { ...f, referralCode: f.referralCode || undefined } });
            await reload();
            router.replace(next);
          } catch (x) {
            setErr(errorMessage(x));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1 className="h1 text-center">{t('auth.register')}</h1>
        <Field label={t('common.name')}><input className="input" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} /></Field>
        <Field label={t('auth.email')}><input className="input" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>
        <Field label={t('auth.password')} hint="At least 8 characters with a letter and a number">
          <input className="input" type="password" autoComplete="new-password" minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
        </Field>
        <Field label={`Referral code (${t('common.optional')})`}><input className="input" value={f.referralCode} onChange={(e) => setF({ ...f, referralCode: e.target.value.toUpperCase() })} /></Field>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={f.acceptTerms} onChange={(e) => setF({ ...f, acceptTerms: e.target.checked })} required />
          <span>{t('auth.terms')}</span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={f.marketingConsent} onChange={(e) => setF({ ...f, marketingConsent: e.target.checked })} />
          <span>Send me offers and updates by email, SMS and WhatsApp</span>
        </label>
        <ErrorNote error={err} />
        <button className="btn btn-primary w-full" disabled={busy}>{t('auth.register')}</button>
        <p className="text-center text-sm">Already registered? <Link href="/login" className="font-medium text-brand-700">{t('auth.signIn')}</Link></p>
        <p className="text-center text-xs text-slate-500">You will verify your mobile number before contacting sellers.</p>
      </form>
    </div>
  );
}
