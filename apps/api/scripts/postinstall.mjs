// Generates the Prisma client after `npm install` / `npm ci`, so a fresh checkout works without
// a separate `prisma generate`. Skipped when the schema is not present yet (Docker dependency layer).
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';

if (existsSync(new URL('../prisma/schema.prisma', import.meta.url))) {
  execSync('npx prisma generate', { cwd: new URL('..', import.meta.url), stdio: 'inherit' });
}
