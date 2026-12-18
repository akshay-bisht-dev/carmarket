'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { ErrorNote, Field, Notice } from '@/components/ui';

export default function ResetPage() {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setToken(new URLSearchParams(location.search).get('token') ?? ''), []);
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <form
        className="card space-y-4 p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api('/auth/password/reset', { method: 'POST', body: { token, password } });
            setDone(true);
          } catch (x) {
            setErr(errorMessage(x));
          }
        }}
      >
        <h1 className="h1">Choose a new password</h1>
        {done ? (
          <Notice tone="success">Password updated. All other sessions were signed out. <Link href="/login" className="font-medium underline">Sign in</Link></Notice>
        ) : (
          <>
            <Field label="New password" hint="At least 8 characters with a letter and a number">
              <input className="input" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} required />
            </Field>
            <ErrorNote error={err} />
            <button className="btn btn-primary w-full" disabled={!token}>Update password</button>
          </>
        )}
      </form>
    </div>
  );
}
