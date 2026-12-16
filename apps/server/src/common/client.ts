import type { Request } from 'express';

/** Откуда пришёл запрос: для истории входов, списка устройств и подозрительной активности. */
export type Ctx = { ip: string | null; ua: string; client: string };

export function ctxOf(req: Request): Ctx {
  const ip = req.ip ?? null;
  const ua = String(req.headers['user-agent'] ?? '').slice(0, 300);
  const client = String(req.headers['x-shader-client'] ?? '').replace(/[^\p{L}\p{N} .,;:()/_+-]/gu, '').slice(0, 100);
  return { ip: ip && /^[0-9a-f:.]+$/i.test(ip) ? ip.replace(/^::ffff:/, '') : null, ua, client };
}
