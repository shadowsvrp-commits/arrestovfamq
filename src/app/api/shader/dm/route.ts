import { memberOrNull } from '@/lib/guard';
import { dmSince, markRead, peerRead, threadId } from '@/lib/shader/dm';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const num = (x: string | null) => {
  const n = Number(x ?? 0);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
};

/**
 * Открытая переписка спрашивает раз в пару секунд: новые сообщения после after,
 * изменённые и удалённые с since, до какого места прочитал собеседник. Заодно отмечаем прочитанным.
 */
export async function GET(req: Request) {
  const me = await memberOrNull();
  if (!me) return Response.json({ ok: false }, { status: 401 });
  const url = new URL(req.url);
  const peer = num(url.searchParams.get('with'));
  const after = num(url.searchParams.get('after'));
  const sinceMs = num(url.searchParams.get('since'));
  const thread = peer ? await threadId(me.id, peer) : null;
  if (!thread) return Response.json({ ok: true, messages: [], read: 0 }, { headers: { 'cache-control': 'no-store' } });
  const since = new Date(Math.max(Date.now() - 600_000, sinceMs ? sinceMs - 3000 : Date.now() - 60_000));
  const messages = await dmSince(thread, after, since);
  const top = messages.reduce((m, x) => Math.max(m, x.id), after);
  if (url.searchParams.get('seen') === '1' && top) await markRead(thread, me.id, top);
  return Response.json({ ok: true, messages, read: await peerRead(thread, me.id) }, { headers: { 'cache-control': 'no-store' } });
}
