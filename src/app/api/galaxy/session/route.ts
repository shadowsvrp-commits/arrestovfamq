import { route } from '@/lib/galaxy/http';
import { gameUser, revokeToken } from '@/lib/galaxy/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Кто вошёл. */
export const GET = route(async (req) => {
  const u = await gameUser(req);
  return { ok: true, nick: u.nick };
});

/** Выйти из Галактики на этом компьютере: ключ удаляется на сервере. */
export const DELETE = route(async (req) => {
  const u = await gameUser(req);
  await revokeToken(u.tokenId, u.userId);
  return { ok: true };
});
