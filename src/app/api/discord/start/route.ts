import { randomBytes } from 'node:crypto';
import { getCurrentUser } from '@/lib/auth';
import { authorizeUrl, discordReady, getDiscordSettings, redirectUri, siteOrigin } from '@/lib/discord';
import { savePending } from '@/lib/discord-flow';
import { hit, retryAfter } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Свой ответ вместо Response.redirect: у того заголовки только для чтения, и cookie не записалась бы. */
const go = (url: string, status = 303) => new Response(null, { status, headers: { Location: url, 'Cache-Control': 'no-store' } });

const back = (origin: string, code: string) => go(`${origin}/profile?discord=${code}#discord`, 303);

/** Профиль → «Привязать Discord»: уводим на страницу разрешения Discord. */
export async function GET(req: Request) {
  const origin = await siteOrigin();
  const me = await getCurrentUser();
  if (!me) return go(`${origin}/login?next=%2Fprofile`, 303);
  if (!(await discordReady())) return back(origin, 'off');
  const bucket = `discord:user:${me.id}`;
  if (await retryAfter(bucket, 10, 600)) return back(origin, 'often');
  await hit(bucket);

  const q = new URL(req.url).searchParams;
  const state = randomBytes(18).toString('base64url');
  await savePending({ state, userId: me.id, avatar: q.get('avatar') === '1', name: q.get('name') === '1' });
  const { clientId } = await getDiscordSettings();
  return go(authorizeUrl(clientId, redirectUri(origin), state), 303);
}
