import { body, route } from '@/lib/galaxy/http';
import { createChar, gameUser, GxError } from '@/lib/galaxy/server';
import { hit, retryAfter } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Создать пилота в мире. */
export const POST = route(async (req) => {
  const u = await gameUser(req);
  const b = await body(req);
  const bucket = `gchar:u:${u.userId}`;
  if (await retryAfter(bucket, 20, 3600)) throw new GxError('Слишком много попыток — попробуйте через час', 429, 'rate');
  await hit(bucket);
  return { ok: true, ...(await createChar(u.userId, { world: String(b.world ?? ''), name: String(b.name ?? ''), origin: String(b.origin ?? ''), hue: Number(b.hue) })) };
});
