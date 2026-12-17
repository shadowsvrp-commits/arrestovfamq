import { route } from '@/lib/galaxy/http';
import { gameUser, worldsFor } from '@/lib/galaxy/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  const u = await gameUser(req);
  return { ok: true, nick: u.nick, worlds: await worldsFor(u.userId) };
});
