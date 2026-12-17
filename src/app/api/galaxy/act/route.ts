import { body, route } from '@/lib/galaxy/http';
import { doAction, gameUser, GxError, parseAction } from '@/lib/galaxy/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Действие пилота. Сервер проверяет его по правилам и сохраняет итог. */
export const POST = route(async (req) => {
  const u = await gameUser(req);
  const b = await body(req);
  const a = parseAction(b.action);
  if (!a) throw new GxError('Неверное действие', 400, 'bad');
  return doAction(u.userId, String(b.world ?? ''), a);
});
