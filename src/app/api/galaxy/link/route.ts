import { body, route } from '@/lib/galaxy/http';
import { cleanDevice, GxError, startLink } from '@/lib/galaxy/server';
import { hit, retryAfter } from '@/lib/rate-limit';
import { ipKey } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Игра просит код входа. Игрок вводит его в приложении SHADER. */
export const POST = route(async (req) => {
  const b = await body(req);
  const ip = await ipKey();
  const bucket = `glink:ip:${ip}`;
  const wait = await retryAfter(bucket, 10, 600);
  if (wait) throw new GxError(`Слишком много кодов подряд — подождите ${Math.ceil(wait / 60)} мин`, 429, 'rate');
  await hit(bucket);
  return { ok: true, ...(await startLink(cleanDevice(b.device), ip)) };
});
