import 'server-only';
import { cookies } from 'next/headers';

const API = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';
// How long public API responses are cached by the web server, in seconds. Set to 0 to disable caching,
// e.g. for end-to-end tests that reseed the database under a running server.
const DEFAULT_REVALIDATE = Number(process.env.SSR_REVALIDATE_SECONDS ?? 60);

/** Server-side fetch to the API, forwarding the visitor's session cookie. Returns null on 404. */
export async function sfetch<T = any>(path: string, init: { revalidate?: number; auth?: boolean } = {}): Promise<T | null> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const headers: Record<string, string> = {};
  if (init.auth) {
    const jar = await cookies();
    const at = jar.get('cm_at')?.value;
    if (at) headers.authorization = `Bearer ${at}`;
  }
  try {
    const res = await fetch(`${API}/api/v1${path}`, {
      headers,
      ...(init.auth || DEFAULT_REVALIDATE <= 0 ? { cache: 'no-store' as const } : { next: { revalidate: init.revalidate ?? DEFAULT_REVALIDATE } }),
    });
    if (res.status === 404) return null;
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
