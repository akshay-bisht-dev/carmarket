import { env } from '../config/env.js';
import { redis } from './redis.js';
import { tooMany } from './errors.js';

/** Fixed-window limiter backed by Redis. Fails open if Redis is unavailable. */
export async function hitRateLimit(key: string, max: number, windowSec: number) {
  if (!env.RATE_LIMIT_ENABLED) return;
  let count: number;
  try {
    const k = `rl:${key}:${Math.floor(Date.now() / 1000 / windowSec)}`;
    const r = redis();
    count = await r.incr(k);
    if (count === 1) await r.expire(k, windowSec);
  } catch {
    return;
  }
  if (count > max) throw tooMany();
}
