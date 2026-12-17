import 'server-only';
import { GxError } from './server';

const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS });

/** Обёртка маршрута Галактики: ошибки правил — понятным текстом, остальное — без подробностей. */
export function route<A extends unknown[]>(fn: (req: Request, ...rest: A) => Promise<unknown>) {
  return async (req: Request, ...rest: A): Promise<Response> => {
    try {
      const out = await fn(req, ...rest);
      return out instanceof Response ? out : json(out);
    } catch (e) {
      if (e instanceof GxError) return json({ ok: false, error: e.message, code: e.code }, e.status);
      console.error('galaxy', e);
      return json({ ok: false, error: 'Сервер Галактики не ответил — попробуйте ещё раз', code: 'server' }, 500);
    }
  };
}

/** Тело запроса — JSON не больше 4 КБ. */
export async function body(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 4096) throw new GxError('Слишком большой запрос', 413, 'big');
  try {
    const v = JSON.parse(text || '{}') as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    throw new GxError('Неверный запрос', 400, 'bad');
  }
}
