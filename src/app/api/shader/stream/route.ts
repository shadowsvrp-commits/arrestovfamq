import { isSessionAlive, readSessionToken } from '@/lib/auth';
import { db } from '@/lib/db';
import { memberOrNull } from '@/lib/guard';
import { has, P } from '@/lib/shader/perms';
import { ctxById, getVoice, onlineIds, streamMessagesAfter, streamMessagesChanged, type ShMessage } from '@/lib/shader/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const POLL_MS = 1000;
const PING_MS = 15_000;
const CTX_MS = 30_000; // права и сессию перечитываем раз в 30 с
const LIFETIME_MS = 240_000; // потом EventSource сам переподключится

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const toNum = (x: string | null) => {
  const n = Number(x ?? 0);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
};

/**
 * Один поток на сервер SHADER: новые и изменённые сообщения во всех видимых каналах,
 * кто в голосовых, сигналы WebRTC для вас, выход из аккаунта.
 */
export async function GET(req: Request) {
  const me = await memberOrNull();
  const token = await readSessionToken();
  if (!me || !token) return new Response('Unauthorized', { status: 401 });
  const url = new URL(req.url);
  const serverId = toNum(url.searchParams.get('s'));
  let ctx = serverId ? await ctxById(serverId, me) : null;
  if (!ctx) return new Response('Forbidden', { status: 403 });

  // id события — «последнее сообщение:последний сигнал»: при переподключении не теряем ни то, ни другое.
  const [evMsg, evSig] = (req.headers.get('last-event-id') ?? '').split(':');
  let lastId = toNum(evMsg || url.searchParams.get('after'));
  if (!lastId) {
    const [r] = await db()<{ id: number }[]>`select coalesce(max(id), 0)::bigint as id from sh_messages`;
    lastId = Number(r?.id ?? 0);
  }
  let lastSignal = toNum(evSig || url.searchParams.get('sig'));
  if (!lastSignal) {
    const [r] = await db()<{ id: number }[]>`select coalesce(max(id), 0)::bigint as id from sh_signals where to_id = ${me.id}`;
    lastSignal = Number(r?.id ?? 0);
  }
  const sinceMs = Number(url.searchParams.get('since'));
  let changedSince = new Date(Math.max(Date.now() - 600_000, Number.isFinite(sinceMs) && sinceMs > 0 ? sinceMs - 3000 : Date.now()));

  const visibleText = (c: NonNullable<typeof ctx>) => c.channels.filter((ch) => ch.kind === 'text' && has(ch.perms, P.VIEW)).map((ch) => ch.id);
  let channels = visibleText(ctx);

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
      const send = (event: string, data: unknown, withId = false) => {
        if (!closed) controller.enqueue(enc.encode(`${withId ? `id: ${lastId}:${lastSignal}\n` : ''}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      controller.enqueue(enc.encode(`retry: 1500\nid: ${lastId}:${lastSignal}\nevent: hello\ndata: {"sig":${lastSignal}}\n\n`));
      let lastPing = Date.now();
      let lastCtx = Date.now();
      let voiceJson = '';
      let onlineJson = '';
      let tick = 0;
      const sendOnline = async () => {
        const json = JSON.stringify(await onlineIds(serverId));
        if (json !== onlineJson) {
          onlineJson = json;
          controller.enqueue(enc.encode(`event: online\ndata: ${json}\n\n`));
        }
      };
      await sendOnline().catch(() => {});

      while (!closed && Date.now() - started < LIFETIME_MS) {
        try {
          if (Date.now() - lastCtx > CTX_MS) {
            lastCtx = Date.now();
            if (!(await isSessionAlive(token))) {
              send('logout', {});
              break;
            }
            const fresh = await ctxById(serverId, me);
            if (!fresh) {
              send('kicked', {});
              break;
            }
            const before = channels.join(',');
            ctx = fresh;
            channels = visibleText(ctx);
            if (before !== channels.join(',')) send('perms', {});
            await sendOnline();
          }
          const msgs: ShMessage[] = await streamMessagesAfter(channels, lastId);
          for (const m of msgs) {
            lastId = m.id;
            send('message', m, true);
          }
          const changed = await streamMessagesChanged(channels, changedSince, lastId);
          for (const m of changed.items) send('update', m);
          if (changed.last) changedSince = changed.last;

          // голос — раз в 2 с, только если что-то поменялось
          if (tick % 2 === 0) {
            const voice = await getVoice(serverId);
            const json = JSON.stringify(voice);
            if (json !== voiceJson) {
              voiceJson = json;
              send('voice', voice);
            }
          }
          const signals = await db()<{ id: number; channel_id: number; from_id: number; kind: string; payload: string }[]>`
            select id, channel_id, from_id, kind, payload from sh_signals
            where to_id = ${me.id} and id > ${lastSignal} and created_at > now() - interval '1 minute'
            order by id limit 50`;
          for (const s of signals) {
            lastSignal = s.id;
            send('signal', { id: s.id, channelId: s.channel_id, from: s.from_id, kind: s.kind, payload: s.payload }, true);
          }
          if (Date.now() - lastPing > PING_MS) {
            controller.enqueue(enc.encode(': ping\n\n'));
            lastPing = Date.now();
          }
        } catch {
          // временная ошибка базы — попробуем на следующем круге
        }
        tick++;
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
