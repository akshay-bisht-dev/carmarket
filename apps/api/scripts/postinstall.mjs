// Generates the Prisma client after `npm install` / `npm ci`, so a fresh checkout works without
// a separate `prisma generate`. Uses only the locally installed CLI (never `npx`, which could fetch
// a different major version), and is skipped when the schema or CLI is not present yet
// (for example in the Docker dependency layer).
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';

const root = new URL('..', import.meta.url);
if (!existsSync(new URL('prisma/schema.prisma', root))) process.exit(0);

let cli;
try {
  cli = createRequire(new URL('package.json', root)).resolve('prisma/build/index.js');
} catch {
  console.warn('[postinstall] Prisma CLI not installed yet; skipping prisma generate');
  process.exit(0);
}
execFileSync(process.execPath, [cli, 'generate'], { cwd: root, stdio: 'inherit' });
