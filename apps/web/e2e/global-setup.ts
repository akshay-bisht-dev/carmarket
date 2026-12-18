import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { request, type FullConfig } from '@playwright/test';

export const USERS = ['admin', 'customer', 'unverified', 'dealer', 'sales', 'seller'] as const;
export const authFile = (user: string) => resolve(__dirname, '.auth', `${user}.json`);

/**
 * 1. Reseeds the database behind the API so every run starts from the same demo data.
 * 2. Signs each demo user in once and saves the session cookies; specs reuse them, which keeps
 *    the suite well under the login rate limit no matter how often it runs.
 */
export default async function globalSetup(config: FullConfig) {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to run e2e setup with NODE_ENV=production');
  if (process.env.E2E_SKIP_SEED !== '1') {
    execSync('npx tsx --env-file=.env prisma/seed.ts --reset', { cwd: resolve(__dirname, '../../api'), stdio: 'pipe', env: { ...process.env } });
  }
  const baseURL = config.projects[0].use.baseURL!;
  mkdirSync(resolve(__dirname, '.auth'), { recursive: true });
  for (const user of USERS) {
    const ctx = await request.newContext({ baseURL });
    const r = await ctx.post('/api/v1/auth/login', { data: { email: `${user}@carmarket.local`, password: 'Password@123' } });
    if (!r.ok()) throw new Error(`Could not sign in ${user}: ${r.status()} ${await r.text()}`);
    await ctx.storageState({ path: authFile(user) });
    await ctx.dispose();
  }
}
