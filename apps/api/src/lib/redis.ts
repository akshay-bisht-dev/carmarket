import { Redis } from 'ioredis';
import { env } from '../config/env.js';

let client: Redis | null = null;

export function redis(): Redis {
  if (!client) {
    client = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, lazyConnect: false });
    client.on('error', () => {
      /* connection errors are surfaced by commands; avoid crashing the process */
    });
  }
  return client;
}

export async function closeRedis() {
  if (client) {
    await client.quit().catch(() => undefined);
    client = null;
  }
}

/** Read-through cache helper. */
export async function cached<T>(key: string, ttlSec: number, load: () => Promise<T>): Promise<T> {
  try {
    const hit = await redis().get(key);
    if (hit) return JSON.parse(hit) as T;
  } catch {
    return load();
  }
  const value = await load();
  redis()
    .set(key, JSON.stringify(value), 'EX', ttlSec)
    .catch(() => undefined);
  return value;
}

export async function invalidate(pattern: string) {
  try {
    const keys = await redis().keys(pattern);
    if (keys.length) await redis().del(...keys);
  } catch {
    /* ignore */
  }
}
