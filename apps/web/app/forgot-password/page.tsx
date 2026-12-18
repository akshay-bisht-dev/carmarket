'use client';

import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { ErrorNote, Field, Notice } from '@/components/ui';

export default function ForgotPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <form
        className="card space-y-4 p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            await api('/auth/password/forgot', { method: 'POST', body: { email } });
            setSent(true);
          } catch (x) {
            setErr(errorMessage(x));
          }
        }}
      >
        <h1 className="h1">Reset your password</h1>
        {sent ? (
          <Notice tone="success">If an account exists for {email}, we have emailed a reset link. It expires in 30 minutes.</Notice>
        ) : (
          <>
            <Field label="Email"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
            <ErrorNote error={err} />
            <button className="btn btn-primary w-full">Send reset link</button>
          </>
        )}
      </form>
    </div>
  );
}
