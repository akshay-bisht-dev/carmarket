import { defineConfig } from 'vitest/config';

const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/carmarket_test?schema=marketplace';

export default defineConfig({
  test: {
    globalSetup: ['./test/globalSetup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 120_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DB,
      QUEUE_MODE: 'inline',
      OTP_DEV_ECHO: 'true',
      RATE_LIMIT_ENABLED: 'false',
      MFA_ENFORCED: 'true',
      STORAGE_DIR: './storage-test',
      PUBLIC_API_URL: 'http://localhost:4000',
    },
  },
});
