import { isSessionAlive, readSessionToken } from '@/lib/auth';
import { memberOrNull } from '@/lib/guard';
import { getMessagesAfter, getMessagesChanged } from '@/lib/queries';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const POLL_MS = 1000;
const PING_MS = 15_000;
const AUTH_CHECK_MS = 60_000;
const LIFETIME_MS = 240_000; // потом браузер сам переподключится (EventSource)

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function GET(req: Request) {
  const me = await memberOrNull();
  const token = await readSessionToken();
  if (!me || !token) return new Response('Unauthorized', { status: 401 });

  const url = new URL(req.url);
  let lastId = Number(req.headers.get('last-event-id') ?? url.searchParams.get('after') ?? 0);
  if (!Number.isSafeInteger(lastId) || lastId < 0) lastId = 0;
  // С какого момента слать правки и удаления: время загрузки страницы (с запасом), но не старше 10 минут.
  const sinceMs = Number(url.searchParams.get('since'));
  let changedSince = new Date(Math.max(Date.now() - 600_000, Number.isFinite(sinceMs) ? sinceMs - 3000 : Date.now()));

  const enc = new TextEncoder();
  const started = Date.now();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const close = () => {
        if (closed) return;
        closed = true;
        try { controller.close(); } catch { /* уже закрыт */ }
      };
      req.signal.addEventListener('abort', close);
      const send = (chunk: string) => {
        if (!closed) controller.enqueue(enc.encode(chunk));
      };

      send('retry: 1500\n: connected\n\n');
      let lastPing = Date.now();
      let lastAuth = Date.now();

      while (!closed && Date.now() - started < LIFETIME_MS) {
        try {
          if (Date.now() - lastAuth > AUTH_CHECK_MS) {
            lastAuth = Date.now();
            if (!(await isSessionAlive(token))) {
              send('event: logout\ndata: {}\n\n');
              break;
            }
          }
          const fresh = await getMessagesAfter(lastId);
          for (const m of fresh) {
            send(`id: ${m.id}\nevent: message\ndata: ${JSON.stringify(m)}\n\n`);
            lastId = m.id;
          }
          const changed = await getMessagesChanged(changedSince, lastId);
          for (const m of changed.items) send(`event: update\ndata: ${JSON.stringify(m)}\n\n`);
          if (changed.last) changedSince = changed.last;
          if (Date.now() - lastPing > PING_MS) {
            send(': ping\n\n');
            lastPing = Date.now();
          }
        } catch {
          // временная ошибка базы — попробуем на следующем круге
        }
        await sleep(POLL_MS);
      }
      close();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
