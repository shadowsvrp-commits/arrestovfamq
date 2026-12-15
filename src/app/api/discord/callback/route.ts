import { timingSafeEqual } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth';
import { setAvatar } from '@/lib/avatar';
import { db } from '@/lib/db';
import { cleanDisplayName, downloadDiscordAvatar, fetchDiscordUser, redirectUri, siteOrigin } from '@/lib/discord';
import { takePending } from '@/lib/discord-flow';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Свой ответ вместо Response.redirect: у того заголовки только для чтения, и cookie не записалась бы. */
const go = (url: string, status = 303) => new Response(null, { status, headers: { Location: url, 'Cache-Control': 'no-store' } });

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Discord вернул человека сюда с кодом: проверяем state, берём профиль и привязываем. */
export async function GET(req: Request) {
  const origin = await siteOrigin();
  const back = (code: string) => go(`${origin}/profile?discord=${code}#discord`, 303);
  const q = new URL(req.url).searchParams;
  const pending = await takePending();
  const me = await getCurrentUser();
  if (!me) return go(`${origin}/login?next=%2Fprofile`, 303);
  if (!pending || pending.userId !== me.id || !same(pending.state, q.get('state') ?? '')) return back('expired');
  if (q.get('error')) return back(q.get('error') === 'access_denied' ? 'denied' : 'failed');
  const code = q.get('code') ?? '';
  if (!/^[A-Za-z0-9_-]{10,100}$/.test(code)) return back('failed');

  const du = await fetchDiscordUser(code, redirectUri(origin));
  if ('error' in du) return back(du.error === 'off' ? 'off' : 'failed');

  // Один Discord — один аккаунт (в том числе заблокированный: его Discord занят навсегда).
  const [taken] = await db()<{ id: number }[]>`select id from users where discord_id = ${du.id} and id <> ${me.id}`;
  if (taken) return back('taken');

  const fields = {
    discord_id: du.id,
    discord_username: du.username,
    discord_name: du.name,
    discord: du.username,
  };
  try {
    await db()`
      update users set discord_id = ${fields.discord_id}, discord_username = ${fields.discord_username},
        discord_name = ${fields.discord_name}, discord = ${fields.discord}, discord_linked_at = now()
      where id = ${me.id}`;
  } catch {
    return back('taken');
  }

  let result = 'linked';
  if (pending.name) {
    const name = cleanDisplayName(du.name ?? du.username);
    if (name) await db()`update users set game_name = ${name} where id = ${me.id}`;
  }
  if (pending.avatar) {
    const img = du.avatar ? await downloadDiscordAvatar(du.id, du.avatar) : null;
    const saved = img ? await setAvatar(me.id, img) : null;
    if (!saved || 'error' in saved) result = du.avatar ? 'linked-noavatar' : 'linked-defaultavatar';
  }
  revalidatePath('/', 'layout');
  return back(result);
}
