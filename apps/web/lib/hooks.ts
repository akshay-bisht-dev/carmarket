'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage, type ApiOptions } from './api';

/** Minimal data hook: fetch on mount / key change, expose reload. */
export function useApi<T = any>(path: string | null, opts: ApiOptions = {}) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      setData(await api<T>(path, optsRef.current));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    load();
  }, [load]);
  return { data, error, loading, reload: load, setData };
}

/** Wrap an async action with busy/error state. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async <R,>(fn: () => Promise<R>): Promise<R | undefined> => {
    setBusy(true);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(errorMessage(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run, setError };
}

const COMPARE_KEY = 'cm_compare';
export function useCompare() {
  const [ids, setIds] = useState<Array<{ id: string; title: string }>>([]);
  useEffect(() => {
    const read = () => setIds(JSON.parse(localStorage.getItem(COMPARE_KEY) ?? '[]'));
    read();
    window.addEventListener('cm-compare', read);
    return () => window.removeEventListener('cm-compare', read);
  }, []);
  const save = (next: Array<{ id: string; title: string }>) => {
    localStorage.setItem(COMPARE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event('cm-compare'));
  };
  return {
    items: ids,
    has: (id: string) => ids.some((x) => x.id === id),
    toggle: (item: { id: string; title: string }, max = 4) => {
      if (ids.some((x) => x.id === item.id)) return save(ids.filter((x) => x.id !== item.id)), true;
      if (ids.length >= max) return false;
      save([...ids, item]);
      return true;
    },
    clear: () => save([]),
  };
}

/** Data hook for dealer-scoped endpoints: re-fetches when the active dealership changes. */
export function useDealerApi<T = any>(path: string | null, dealerVersion: string | null) { // eslint-disable-line @typescript-eslint/no-explicit-any
  return useApi<T>(path && dealerVersion ? `${path}${path.includes('?') ? '&' : '?'}_d=${dealerVersion}` : null, { dealer: true });
}
