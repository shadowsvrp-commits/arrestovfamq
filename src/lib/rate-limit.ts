import 'server-only';
import { db } from './db';

/**
 * Сколько секунд ждать, если в «корзине» уже limit событий за windowSec. 0 — можно.
 */
export async function retryAfter(bucket: string, limit: number, windowSec: number): Promise<number> {
  const [row] = await db()<{ n: number; oldest: Date | null }[]>`
    select count(*)::int as n, min(created_at) as oldest
    from auth_attempts
    where bucket = ${bucket} and created_at > now() - make_interval(secs => ${windowSec})`;
  if (!row || row.n < limit || !row.oldest) return 0;
  const waitMs = row.oldest.getTime() + windowSec * 1000 - Date.now();
  return Math.max(1, Math.ceil(waitMs / 1000));
}

export async function hit(...buckets: string[]): Promise<void> {
  if (buckets.length === 0) return;
  await db()`insert into auth_attempts ${db()(buckets.map((bucket) => ({ bucket })))}`;
}

export async function clear(bucket: string): Promise<void> {
  await db()`delete from auth_attempts where bucket = ${bucket}`;
}

/** Уборка старых записей (вызывается изредка при входе). */
export async function sweep(): Promise<void> {
  await db()`delete from auth_attempts where created_at < now() - interval '1 day'`;
  await db()`delete from sessions where expires_at < now()`;
}

export function minutesText(sec: number): string {
  const m = Math.ceil(sec / 60);
  return `${m} мин`;
}
