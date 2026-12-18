import { Worker } from 'bullmq';
import { redis, closeRedis } from './lib/redis.js';
import { handlers, QUEUE } from './lib/queue.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';
import { startScheduler } from './jobs/scheduler.js';
import './modules/index.js'; // registers job handlers

const worker = new Worker(
  QUEUE,
  async (job) => {
    const h = handlers.get(job.name);
    if (!h) throw new Error(`No handler for job ${job.name}`);
    await h(job.data);
  },
  { connection: redis(), concurrency: 8 },
);
worker.on('failed', (job, err) => logger.error({ err, job: job?.name, id: job?.id }, 'job failed'));
const stop = startScheduler();
logger.info('worker started');

async function shutdown() {
  stop();
  await worker.close();
  await prisma.$disconnect();
  await closeRedis();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
