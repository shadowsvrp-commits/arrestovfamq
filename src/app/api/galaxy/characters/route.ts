import { body, route } from '@/lib/galaxy/http';
import { createChar, gameUser, GxError, updateLook } from '@/lib/galaxy/server';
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
  return {
    ok: true,
    ...(await createChar(u.userId, { world: String(b.world ?? ''), name: String(b.name ?? ''), origin: String(b.origin ?? ''), hue: Number(b.hue), look: b.look })),
  };
});

/** Изменить внешность своего пилота (облик и цвет). Имя, уровень и прогресс так не меняются. */
export const PATCH = route(async (req) => {
  const u = await gameUser(req);
  const b = await body(req);
  const bucket = `glook:u:${u.userId}`;
  if (await retryAfter(bucket, 60, 3600)) throw new GxError('Слишком часто — попробуйте позже', 429, 'rate');
  await hit(bucket);
  return { ok: true, ...(await updateLook(u.userId, String(b.world ?? ''), { look: b.look, hue: b.hue })) };
});
