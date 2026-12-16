import { redis } from '../db/redis.js';
import { fail } from './errors.js';

/** Счётчик попыток в окне. Превышение → 429 с временем ожидания. */
export async function limit(key: string, max: number, windowSec: number, message = 'Слишком много попыток') {
  const k = `rl:${key}`;
  const [[, n], [, ttl]] = (await redis.multi().incr(k).ttl(k).exec()) as [[null, number], [null, number]];
  if (ttl < 0) await redis.expire(k, windowSec);
  if (n > max) {
    const wait = ttl > 0 ? ttl : windowSec;
    fail(429, 'rate_limited', `${message}. Попробуйте через ${wait < 90 ? `${wait} сек.` : `${Math.ceil(wait / 60)} мин.`}`, { retryAfter: wait });
  }
}
export const resetLimit = (key: string) => redis.del(`rl:${key}`);
