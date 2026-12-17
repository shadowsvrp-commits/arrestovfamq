import { accessTo, GAMES, liveRelease } from '@/lib/games';
import { memberOrNull } from '@/lib/guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Каталог игр для лаунчера SHADER: что показать в магазине этому аккаунту.
 * Нет доступа — игра остаётся «Скоро», без версии и без ссылок.
 */
export async function GET() {
  const me = await memberOrNull();
  const games = await Promise.all(
    GAMES.map(async (g) => {
      const access = accessTo(g, me);
      const rel = access === 'none' ? null : await liveRelease(g.id);
      return {
        id: g.id,
        access,
        ...(access === 'none'
          ? { name: 'СКОРО', tagline: 'Новая игра SHADER', about: '' }
          : { name: g.name, tagline: g.tagline, about: g.about, version: rel?.version ?? null }),
      };
    }),
  );
  return Response.json({ ok: true, signedIn: !!me, nick: me?.nick ?? null, games }, { headers: { 'cache-control': 'no-store' } });
}
