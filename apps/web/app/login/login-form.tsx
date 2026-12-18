'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useApp } from '@/components/providers';
import { ErrorNote, Field } from '@/components/ui';
import { GoogleButton } from '@/components/google-button';

type Step = 'phone' | 'code' | 'email' | 'mfa';

export function LoginForm() {
  const { t, reload } = useApp();
  const router = useRouter();
  const sp = useSearchParams();
  const next = sp.get('next') && sp.get('next')!.startsWith('/') && !sp.get('next')!.startsWith('//') ? sp.get('next')! : '/';
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [needsSignup, setNeedsSignup] = useState(false);
  const [name, setName] = useState('');
  const [terms, setTerms] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfa, setMfa] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const finish = useCallback(
    async (r: { mfaRequired: boolean; user: { privileged: boolean; mfaEnabled: boolean } }) => {
      if (r.mfaRequired) return setStep('mfa');
      await reload();
      router.replace(r.user.privileged && !r.user.mfaEnabled && next === '/' ? '/account/security?setup=mfa' : next);
      router.refresh();
    },
    [next, reload, router],
  );

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(errorMessage(e));
      const d = (e as { details?: { needsSignup?: boolean } }).details;
      if (d?.needsSignup) setNeedsSignup(true);
    } finally {
      setBusy(false);
    }
  };

  const onGoogle = useCallback(
    (idToken: string) => {
      run(async () => finish(await api('/auth/google', { method: 'POST', body: { idToken } })));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [finish],
  );

  return (
    <div className="card p-6 sm:p-8">
      <h1 className="h1 mb-6 text-center">{t('auth.title')}</h1>

      {step === 'phone' && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const r = await api<{ devCode?: string }>('/auth/otp/request', { method: 'POST', body: { phone, purpose: 'LOGIN' } });
              setDevCode(r.devCode ?? null);
              setStep('code');
            });
          }}
        >
          <Field label={t('auth.mobile')}>
            <div className="flex">
              <span className="flex items-center rounded-l-lg border border-r-0 border-slate-300 bg-slate-50 px-3 text-sm">+91</span>
              <input className="input rounded-l-none" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" required />
            </div>
          </Field>
          <button className="btn btn-primary w-full" disabled={busy}>{t('auth.sendOtp')}</button>
        </form>
      )}

      {step === 'code' && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () =>
              finish(
                await api('/auth/otp/verify', {
                  method: 'POST',
                  body: { phone, code, ...(needsSignup ? { name: name || undefined, acceptTerms: terms, referralCode: sp.get('ref') ?? undefined } : {}) },
                }),
              ),
            );
          }}
        >
          <p className="text-sm text-slate-600">Code sent to +91 {phone}. <button type="button" className="text-brand-700" onClick={() => setStep('phone')}>Change</button></p>
          <Field label={t('auth.otp')}>
            <input className="input text-center text-lg tracking-[0.5em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required />
          </Field>
          {devCode && <p className="text-xs text-slate-500">Development mode code: <code>{devCode}</code></p>}
          {needsSignup && (
            <>
              <Field label={t('common.name')}>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </Field>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} className="mt-0.5" required />
                <span>{t('auth.terms')} (<Link href="/p/terms" className="text-brand-700">terms</Link>, <Link href="/p/privacy" className="text-brand-700">privacy</Link>)</span>
              </label>
            </>
          )}
          <button className="btn btn-primary w-full" disabled={busy || code.length !== 6}>{t('auth.verify')}</button>
        </form>
      )}

      {step === 'email' && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => finish(await api('/auth/login', { method: 'POST', body: { email, password } })));
          }}
        >
          <Field label={t('auth.email')}>
            <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <Field label={t('auth.password')}>
            <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </Field>
          <div className="text-right text-sm"><Link href="/forgot-password" className="text-brand-700">{t('auth.forgot')}</Link></div>
          <button className="btn btn-primary w-full" disabled={busy}>{t('auth.signIn')}</button>
        </form>
      )}

      {step === 'mfa' && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await api('/auth/mfa/verify', { method: 'POST', body: { code: mfa } });
              await reload();
              router.replace(next === '/' ? '/admin' : next);
              router.refresh();
            });
          }}
        >
          <p className="text-sm text-slate-600">Enter the 6-digit code from your authenticator app.</p>
          <input className="input text-center text-lg tracking-[0.5em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfa} onChange={(e) => setMfa(e.target.value.replace(/\D/g, ''))} aria-label="Authentication code" required />
          <button className="btn btn-primary w-full" disabled={busy || mfa.length !== 6}>{t('auth.verify')}</button>
        </form>
      )}

      <div className="mt-4"><ErrorNote error={err} /></div>

      {step !== 'mfa' && (
        <>
          <div className="my-6 flex items-center gap-3 text-xs text-slate-400"><span className="h-px flex-1 bg-slate-200" />or<span className="h-px flex-1 bg-slate-200" /></div>
          <div className="space-y-3">
            <GoogleButton onToken={onGoogle} />
            {step === 'email' ? (
              <button className="btn btn-secondary w-full" onClick={() => setStep('phone')}>{t('auth.useMobile')}</button>
            ) : (
              <button className="btn btn-secondary w-full" onClick={() => setStep('email')}>{t('auth.useEmail')}</button>
            )}
          </div>
          <p className="mt-6 text-center text-sm">{t('auth.noAccount')} <Link href={`/register?next=${encodeURIComponent(next)}`} className="font-medium text-brand-700">{t('auth.register')}</Link></p>
        </>
      )}
    </div>
  );
}
