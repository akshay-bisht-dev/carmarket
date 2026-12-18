import { Suspense } from 'react';
import { LoginForm } from './login-form';

export const metadata = { title: 'Sign in', robots: { index: false } };

export default function LoginPage() {
  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <Suspense>
        <LoginForm />
      </Suspense>
    </div>
  );
}
