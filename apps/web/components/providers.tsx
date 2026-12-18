'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { translator, type Locale, type T } from '@/lib/i18n';

export interface Me {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  phoneVerified: boolean;
  locale: Locale;
  roles: string[];
  permissions: string[];
  privileged: boolean;
  mfaEnabled: boolean;
  hasPassword: boolean;
  referralCode: string | null;
  dealerships: Array<{ id: string; displayName: string; slug: string; status: string; memberRole: string }>;
}

interface Ctx {
  me: Me | null;
  loading: boolean;
  reload: () => Promise<Me | null>;
  logout: () => Promise<void>;
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: T;
  can: (perm: string) => boolean;
}

const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ children, initialLocale }: { children: ReactNode; initialLocale: Locale }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  const reload = useCallback(async () => {
    try {
      const u = await api<Me>('/auth/me');
      setMe(u);
      return u;
    } catch {
      setMe(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const setLocale = useCallback(
    async (l: Locale) => {
      document.cookie = `locale=${l}; path=/; max-age=31536000; samesite=lax`;
      setLocaleState(l);
      // Save to the profile before reloading, or the reload can cancel the request.
      if (me) await api('/auth/me', { method: 'PATCH', body: { locale: l } }).catch(() => undefined);
      location.reload();
    },
    [me],
  );

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    localStorage.removeItem('cm_dealer');
    setMe(null);
    location.href = '/';
  }, []);

  const value = useMemo<Ctx>(
    () => ({ me, loading, reload, logout, locale, setLocale, t: translator(locale), can: (p) => !!me?.permissions.includes(p) }),
    [me, loading, reload, logout, locale, setLocale],
  );
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp outside provider');
  return c;
}
