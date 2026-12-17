import { route } from '@/lib/galaxy/http';
import { gameUser, getState } from '@/lib/galaxy/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Пилот «на сейчас», кто рядом и что случилось с прошлого запроса. */
export const GET = route(async (req) => {
  const u = await gameUser(req);
  const world = new URL(req.url).searchParams.get('world') ?? '';
  return { ok: true, ...(await getState(u.userId, world)) };
});
