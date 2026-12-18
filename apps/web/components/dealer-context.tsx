'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useApp } from './providers';

interface DealerCtx {
  dealerId: string | null;
  dealer: { id: string; displayName: string; status: string; memberRole: string } | null;
  switchTo: (id: string) => void;
  version: number;
}
const Ctx = createContext<DealerCtx>({ dealerId: null, dealer: null, switchTo: () => undefined, version: 0 });

/** Business rule 3: a user can manage several dealerships; the active one is sent as x-dealer-id. */
export function DealerProvider({ children }: { children: ReactNode }) {
  const { me } = useApp();
  const [dealerId, setDealerId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!me) return;
    const saved = localStorage.getItem('cm_dealer');
    const valid = me.dealerships.find((d) => d.id === saved) ?? me.dealerships[0];
    if (valid) {
      localStorage.setItem('cm_dealer', valid.id);
      setDealerId(valid.id);
    }
  }, [me]);
  const switchTo = (id: string) => {
    localStorage.setItem('cm_dealer', id);
    setDealerId(id);
    setVersion((v) => v + 1);
  };
  const dealer = me?.dealerships.find((d) => d.id === dealerId) ?? null;
  return <Ctx.Provider value={{ dealerId, dealer, switchTo, version }}>{children}</Ctx.Provider>;
}

export const useDealer = () => useContext(Ctx);
