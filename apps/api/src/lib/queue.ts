import { Queue } from 'bullmq';
import { env } from '../config/env.js';
import { logger } from './logger.js';
import { redis } from './redis.js';

/**
 * Background jobs. In `inline` mode (tests, simple dev) jobs run immediately in-process;
 * in `bullmq` mode they are pushed to Redis and processed by `src/worker.ts`.
 */
export type JobHandler = (data: any) => Promise<void>; // eslint-disable-line @typescript-eslint/no-explicit-any
export const handlers = new Map<string, JobHandler>();
const queues = new Map<string, Queue>();

export const QUEUE = 'carmarket';

export function registerJob(name: string, handler: JobHandler) {
  handlers.set(name, handler);
}

export async function enqueue(name: string, data: unknown, opts: { delayMs?: number } = {}) {
  if (env.QUEUE_MODE === 'inline') {
    const h = handlers.get(name);
    if (!h) return logger.warn({ name }, 'no handler registered for job');
    try {
      await h(data);
    } catch (err) {
      logger.error({ err, name }, 'inline job failed');
    }
    return;
  }
  let q = queues.get(QUEUE);
  if (!q) {
    q = new Queue(QUEUE, { connection: redis() });
    queues.set(QUEUE, q);
  }
  await q.add(name, data, { delay: opts.delayMs, attempts: 5, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: 1000, removeOnFail: 5000 });
}
