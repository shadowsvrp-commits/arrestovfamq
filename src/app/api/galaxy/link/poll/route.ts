import { body, route } from '@/lib/galaxy/http';
import { pollLink } from '@/lib/galaxy/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Игра спрашивает, подтвердили ли код. Ключ выдаётся один раз. */
export const POST = route(async (req) => {
  const b = await body(req);
  return { ok: true, ...(await pollLink(String(b.secret ?? ''))) };
});
