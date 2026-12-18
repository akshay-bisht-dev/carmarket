import { execSync } from 'node:child_process';

export default function setup() {
  const env = { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/carmarket_test?schema=marketplace', STORAGE_DIR: './storage-test', NODE_ENV: 'test' };
  execSync('npx prisma migrate deploy', { env, stdio: 'pipe' });
  execSync('npx tsx prisma/seed.ts --reset', { env, stdio: 'pipe' });
}
