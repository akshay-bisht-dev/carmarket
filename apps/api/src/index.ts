import { env } from './config/env.js';
import { createApp } from './app.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';
import { closeRedis } from './lib/redis.js';
import { startScheduler } from './jobs/scheduler.js';

const app = createApp();
const server = app.listen(env.PORT, () => logger.info(`API listening on :${env.PORT}`));
// In inline queue mode (single-process dev) the API also runs the periodic sweepers.
const stopScheduler = env.QUEUE_MODE === 'inline' ? startScheduler() : () => undefined;

async function shutdown(signal: string) {
  logger.info({ signal }, 'shutting down');
  stopScheduler();
  server.close(async () => {
    await prisma.$disconnect();
    await closeRedis();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
