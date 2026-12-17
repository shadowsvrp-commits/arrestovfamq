'use server';

import { db } from '@/lib/db';
import { memberOrNull } from '@/lib/guard';
import { hit, retryAfter } from '@/lib/rate-limit';
import { canDm, ensureThread, markRead, type DmMessage } from '@/lib/shader/dm';

type Sent = { ok: true; message: DmMessage; thread: number } | { ok: false; error: string };

const clean = (x: unknown) => String(x ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();

/** Отправить личное сообщение. Писать можно тем, с кем есть общий сервер. */
export async function dmSend(toUser: unknown, text: unknown): Promise<Sent> {
  const me = await memberOrNull();
  if (!me) return { ok: false, error: 'Войдите в аккаунт' };
  const to = Number(toUser);
  const body = clean(text);
  if (!Number.isSafeInteger(to) || to <= 0) return { ok: false, error: 'Кому?' };
  if (!body) return { ok: false, error: 'Пустое сообщение' };
  if (body.length > 2000) return { ok: false, error: 'Сообщение — до 2000 символов' };
  if (!(await canDm(me.id, to))) return { ok: false, error: 'Писать можно тем, с кем у вас есть общий сервер' };
  const bucket = `dm:${me.id}`;
  if (await retryAfter(bucket, 25, 30)) return { ok: false, error: 'Слишком быстро — подождите немного' };
  await hit(bucket);
  const thread = await ensureThread(me.id, to);
  const [m] = await db()<{ id: number; created_at: Date }[]>`
    insert into sh_dm_messages (thread_id, user_id, body) values (${thread}, ${me.id}, ${body}) returning id, created_at`;
  await db()`update sh_dm_threads set last_at = now() where id = ${thread}`;
  await markRead(thread, me.id, Number(m!.id));
  return { ok: true, thread, message: { id: Number(m!.id), userId: me.id, body, at: m!.created_at.toISOString(), edited: false, deleted: false } };
}

/** Удалить своё сообщение. */
export async function dmDelete(messageId: unknown): Promise<boolean> {
  const me = await memberOrNull();
  const id = Number(messageId);
  if (!me || !Number.isSafeInteger(id)) return false;
  const r = await db()`update sh_dm_messages set deleted_at = now() where id = ${id} and user_id = ${me.id} and deleted_at is null`;
  return r.count > 0;
}

/** Изменить своё сообщение (в течение суток). */
export async function dmEdit(messageId: unknown, text: unknown): Promise<boolean> {
  const me = await memberOrNull();
  const id = Number(messageId);
  const body = clean(text);
  if (!me || !Number.isSafeInteger(id) || !body || body.length > 2000) return false;
  const r = await db()`
    update sh_dm_messages set body = ${body}, edited_at = now()
    where id = ${id} and user_id = ${me.id} and deleted_at is null and created_at > now() - interval '1 day'`;
  return r.count > 0;
}
