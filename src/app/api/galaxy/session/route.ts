import { route } from '@/lib/galaxy/http';
import { gameUser, revokeToken } from '@/lib/galaxy/server';
import { accessTo, gameById } from '@/lib/games';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Кто вошёл и есть ли у него доступ к игре (в открытом выпуске — у любого аккаунта SHADER). */
export const GET = route(async (req) => {
  const u = await gameUser(req);
  const access = accessTo(gameById('phantom-cards')!, u);
  return { ok: true, nick: u.nick, access, tester: access === 'test' };
});

/** Выйти из Галактики на этом компьютере: ключ удаляется на сервере. */
export const DELETE = route(async (req) => {
  const u = await gameUser(req);
  await revokeToken(u.tokenId, u.userId);
  return { ok: true };
});
