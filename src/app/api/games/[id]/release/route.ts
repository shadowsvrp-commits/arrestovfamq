import { accessTo, downloadUrls, gameById, isVersion, liveRelease } from '@/lib/games';
import { memberOrNull } from '@/lib/guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const fail = (error: string, status: number) => Response.json({ ok: false, error }, { status, headers: HEADERS });

/**
 * Выпуск игры для лаунчера: манифест и временные (на час) ссылки на части установщика.
 * ?v=1.2.3 — конкретная версия (для «Проверить файлы»), иначе последняя. ?files=1 — со списком файлов.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const game = gameById((await params).id);
  if (!game) return fail('Нет такой игры', 404);
  const me = await memberOrNull();
  if (!me) return fail('Войдите в SHADER', 401);
  if (accessTo(game, me) === 'none') return fail('Игра в закрытом тесте: доступ у администрации SHADER', 403);
  const url = new URL(req.url);
  const v = url.searchParams.get('v');
  if (v !== null && !isVersion(v)) return fail('Неверная версия', 400);
  const rel = await liveRelease(game.id, v ?? undefined);
  if (!rel) return fail(v ? 'Этой версии в магазине уже нет' : 'Выпуск игры ещё не опубликован', 404);
  const urls = await downloadUrls(url.origin, game.id, rel.version, rel.parts.length);
  const { files, ...head } = rel.manifest;
  return Response.json(
    {
      ok: true,
      manifest: url.searchParams.get('files') === '1' ? { ...head, files } : head,
      parts: rel.parts.map((p, i) => ({ ...p, url: urls[i] })),
    },
    { headers: HEADERS },
  );
}
