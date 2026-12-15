import 'server-only';
import { createHash } from 'node:crypto';
import { headers } from 'next/headers';

/** IP клиента (на Vercel — первый адрес из x-forwarded-for). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const fwd = h.get('x-forwarded-for');
  if (fwd) return fwd.split(',')[0]!.trim();
  return h.get('x-real-ip') ?? 'unknown';
}

/** IP храним только в виде хеша. */
export async function ipKey(): Promise<string> {
  return createHash('sha256').update(await clientIp()).digest('hex').slice(0, 32);
}

/** Защита Route Handlers от CSRF: Origin должен совпадать с хостом сайта. */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
