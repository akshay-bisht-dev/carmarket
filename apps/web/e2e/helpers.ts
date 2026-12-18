import { readFileSync } from 'node:fs';
import { expect, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';
import { authFile } from './global-setup';

/** 1×1 PNG used for photo and document uploads. */
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

/** Gives the page the session saved for a demo user in global setup (no extra sign-in). */
export async function login(page: Page, email: string) {
  const user = email.split('@')[0];
  const state = JSON.parse(readFileSync(authFile(user), 'utf8')) as { cookies: Parameters<BrowserContext['addCookies']>[0] };
  await page.context().addCookies(state.cookies);
}

export async function json<T = any>(req: APIRequestContext, path: string): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const r = await req.get(`/api/v1${path}`);
  expect(r.ok(), `GET ${path}: ${r.status()}`).toBeTruthy();
  return r.json();
}

/** Picks the dealership the portal acts on (stored client-side, like the switcher does). */
export async function useDealership(page: Page, slug: string) {
  const me = await json<{ dealerships: Array<{ id: string; slug: string }> }>(page.request, '/auth/me');
  const d = me.dealerships.find((x) => x.slug === slug);
  expect(d, `member of ${slug}`).toBeTruthy();
  await page.addInitScript((id) => localStorage.setItem('cm_dealer', id), d!.id);
  return d!.id;
}

/** Collects uncaught page errors so a spec can assert none happened. */
export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
  return errors;
}
