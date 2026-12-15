'use server';

import { db } from '@/lib/db';
import { memberOrNull } from '@/lib/guard';
import { CHAT_MAX } from '@/lib/chat';
import { getMessagesAfter, getMessagesBefore } from '@/lib/queries';
import { can } from '@/lib/staff';
import type { ChatMessage } from '@/lib/types';

export type SendResult = { ok: true; message: ChatMessage } | { ok: false; error: string };
type Done = { ok: true } | { ok: false; error: string };

/** Своё сообщение можно поправить в течение суток. */
const EDIT_WINDOW_H = 24;

const clean = (raw: unknown) =>
  String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    // управляющие символы, кроме перевода строки и табуляции
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f​-‏‪-‮⁦-⁩]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const toId = (x: unknown) => (Number.isSafeInteger(Number(x)) && Number(x) > 0 ? Number(x) : null);

async function tooFast(userId: number): Promise<string | null> {
  const [recent] = await db()<{ n: number; last: Date | null }[]>`
    select count(*)::int as n, max(created_at) as last
    from messages where user_id = ${userId} and created_at > now() - interval '1 minute'`;
  if (recent?.last && Date.now() - recent.last.getTime() < 1000) return 'Не так быстро';
  if ((recent?.n ?? 0) >= 20) return 'Слишком много сообщений, подождите минуту';
  return null;
}

export async function sendMessage(raw: string, replyTo?: number | null): Promise<SendResult> {
  const me = await memberOrNull();
  if (!me) return { ok: false, error: 'Чат только для участников' };
  const body = clean(raw);
  if (!body) return { ok: false, error: 'Пустое сообщение' };
  if (body.length > CHAT_MAX) return { ok: false, error: `Максимум ${CHAT_MAX} символов` };
  const fast = await tooFast(me.id);
  if (fast) return { ok: false, error: fast };

  let reply: number | null = null;
  const want = toId(replyTo);
  if (want) {
    const [r] = await db()<{ id: number }[]>`select id from messages where id = ${want} and deleted_at is null`;
    if (!r) return { ok: false, error: 'Сообщение, на которое вы отвечаете, удалено' };
    reply = r.id;
  }

  const [row] = await db()<{ id: number }[]>`
    insert into messages (user_id, body, reply_to) values (${me.id}, ${body}, ${reply}) returning id`;
  await markRead(row!.id);
  const [msg] = await getMessagesAfter(row!.id - 1);
  return { ok: true, message: msg! };
}

export async function editMessage(id: unknown, raw: string): Promise<Done> {
  const me = await memberOrNull();
  const msgId = toId(id);
  if (!me || !msgId) return { ok: false, error: 'Нет доступа' };
  const body = clean(raw);
  if (!body) return { ok: false, error: 'Пустое сообщение — удалите его, если не нужно' };
  if (body.length > CHAT_MAX) return { ok: false, error: `Максимум ${CHAT_MAX} символов` };
  const [m] = await db()<{ user_id: number | null; body: string; created_at: Date; deleted_at: Date | null }[]>`
    select user_id, body, created_at, deleted_at from messages where id = ${msgId}`;
  if (!m || m.deleted_at) return { ok: false, error: 'Сообщение удалено' };
  if (Number(m.user_id) !== me.id) return { ok: false, error: 'Можно править только свои сообщения' };
  if (Date.now() - m.created_at.getTime() > EDIT_WINDOW_H * 3600_000) return { ok: false, error: 'Править можно в течение суток' };
  if (m.body === body) return { ok: true };
  await db()`update messages set body = ${body}, edited_at = now(), changed_at = now() where id = ${msgId} and deleted_at is null`;
  return { ok: true };
}

/** Удалить: своё — всегда, чужое — модератор. Текст стирается, в ленте остаётся «Сообщение удалено». */
export async function deleteMessage(id: unknown): Promise<Done> {
  const me = await memberOrNull();
  const msgId = toId(id);
  if (!me || !msgId) return { ok: false, error: 'Нет доступа' };
  const [m] = await db()<{ user_id: number | null; deleted_at: Date | null }[]>`select user_id, deleted_at from messages where id = ${msgId}`;
  if (!m || m.deleted_at) return { ok: true };
  if (Number(m.user_id) !== me.id && !can(me.staffLevel, 'deleteContent')) return { ok: false, error: 'Удалять чужие сообщения может модератор' };
  await db()`update messages set body = '', deleted_at = now(), changed_at = now() where id = ${msgId} and deleted_at is null`;
  return { ok: true };
}

/** Отметить, что дочитал до сообщения id. */
export async function markRead(id: unknown): Promise<void> {
  const me = await memberOrNull();
  const msgId = toId(id);
  if (!me || !msgId) return;
  await db()`
    insert into chat_reads (user_id, last_id) values (${me.id}, least(${msgId}, (select coalesce(max(id), 0) from messages)))
    on conflict (user_id) do update set last_id = greatest(chat_reads.last_id, excluded.last_id), updated_at = now()`;
}

export async function loadOlder(beforeId: unknown): Promise<ChatMessage[]> {
  const me = await memberOrNull();
  const id = toId(beforeId);
  if (!me || !id) return [];
  return getMessagesBefore(id, 60);
}
