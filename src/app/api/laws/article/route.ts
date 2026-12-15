import { memberOrNull } from '@/lib/guard';
import { findLawArticle, isLawKey, recordLawHit } from '@/lib/laws';
import { pickLawServer } from '@/lib/laws-server';

export const dynamic = 'force-dynamic';

/** Текст статьи для всплывающего окна в чате: «УК 12.8» в сообщении → нажали → видно статью. */
export async function GET(req: Request) {
  const me = await memberOrNull();
  if (!me) return Response.json({ error: 'Только для участников' }, { status: 401 });
  const url = new URL(req.url);
  const code = url.searchParams.get('code') ?? '';
  const num = url.searchParams.get('num') ?? '';
  if (!isLawKey(code, num)) return Response.json({ error: 'Неверная ссылка на статью' }, { status: 400 });
  const server = await pickLawServer(url.searchParams.get('s') ?? undefined);
  const art = await findLawArticle(server, code, num);
  if (!art) return Response.json({ error: `В своде ${server} нет статьи ${code} ${num}` }, { status: 404 });
  await recordLawHit(me.id, art.code, art.num);
  return Response.json({ ...art, viewServer: server }, { headers: { 'Cache-Control': 'private, max-age=60' } });
}
