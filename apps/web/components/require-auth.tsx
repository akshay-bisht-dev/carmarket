'use client';

import { useRouter, usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useApp } from './providers';
import { Loading } from './ui';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { me, loading } = useApp();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (!loading && !me) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [loading, me, router, path]);
  if (loading || !me) return <Loading />;
  return <>{children}</>;
}
