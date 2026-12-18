'use client';

/** Browser API client. Same-origin (Next rewrites /api/v1 → API), cookies carry the session. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

let refreshing: Promise<boolean> | null = null;
async function refresh() {
  refreshing ??= fetch('/api/v1/auth/refresh', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: '{}' })
    .then((r) => r.ok)
    .finally(() => setTimeout(() => (refreshing = null), 0));
  return refreshing;
}

export function currentDealerId() {
  return typeof window === 'undefined' ? null : localStorage.getItem('cm_dealer');
}

export interface ApiOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  dealer?: boolean;
  form?: FormData;
}

const NO_REFRESH = ['/auth/refresh', '/auth/login', '/auth/otp', '/auth/register', '/auth/google', '/auth/logout'];

export async function api<T = any>(path: string, opts: ApiOptions = {}, retried = false): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const headers: Record<string, string> = { ...(opts.headers as Record<string, string>) };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (opts.dealer) {
    const d = currentDealerId();
    if (d) headers['x-dealer-id'] = d;
  }
  const res = await fetch(`/api/v1${path}`, {
    ...opts,
    headers,
    credentials: 'include',
    body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  if (res.status === 401 && !retried && !NO_REFRESH.some((p) => path.startsWith(p))) {
    if (await refresh()) return api<T>(path, opts, true);
  }
  if (res.status === 204) return undefined as T;
  const ct = res.headers.get('content-type') ?? '';
  const data = ct.includes('json') ? await res.json() : await res.text();
  if (!res.ok) {
    const e = (data as { error?: { code: string; message: string; details?: unknown } })?.error;
    throw new ApiError(res.status, e?.code ?? 'ERROR', e?.message ?? 'Request failed', e?.details);
  }
  return data as T;
}

export const errorMessage = (e: unknown) => {
  if (e instanceof ApiError) {
    const d = e.details as Array<{ path: string; message: string }> | undefined;
    return Array.isArray(d) && d.length ? `${e.message}: ${d.map((x) => `${x.path ? x.path + ' – ' : ''}${x.message}`).join('; ')}` : e.message;
  }
  return 'Something went wrong. Please try again.';
};

export function track(name: string, properties: Record<string, string | number | boolean> = {}) {
  try {
    let anon = localStorage.getItem('cm_anon');
    if (!anon) localStorage.setItem('cm_anon', (anon = crypto.randomUUID()));
    navigator.sendBeacon?.('/api/v1/growth/events', new Blob([JSON.stringify({ name, anonId: anon, path: location.pathname, properties })], { type: 'application/json' }));
  } catch {
    /* analytics must never break the page */
  }
}
