import { launcherLink } from '@/lib/galaxy/server';
import { accessTo, gameById } from '@/lib/games';
import { memberOrNull } from '@/lib/guard';
import { hit, retryAfter } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status, headers: HEADERS });

/**
 * «Играть» в лаунчере: одноразовый секрет входа для игры. Аккаунт игры — тот же, что вошёл в SHADER;
 * кода и пароля игроку вводить не нужно. Секрет живёт 3 минуты и меняется на ключ игры один раз.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const game = gameById((await params).id);
  if (!game) return fail('Нет такой игры', 404);
  const me = await memberOrNull();
  if (!me) return fail('Войдите в SHADER', 401);
  if (accessTo(game, me) === 'none') return fail('Игра в закрытом тесте: доступ у администрации SHADER', 403);
  const bucket = `glaunch:${me.id}`;
  if (await retryAfter(bucket, 30, 3600)) return fail('Слишком много запусков подряд — подождите немного', 429);
  await hit(bucket);
  const { secret, expiresIn } = await launcherLink(me.id, `${game.name} · SHADER для Windows`);
  return Response.json({ ok: true, secret, expiresIn, nick: me.nick }, { headers: HEADERS });
}
