'use server';

import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { memberOrNull, staffWith } from '@/lib/guard';
import { EVENT_OPEN_MS } from '@/lib/queries';
import { removeImage } from '@/lib/storage';

export type Result = { ok: true } | { ok: false; error: string };

export async function toggleAttend(eventId: number): Promise<Result> {
  const me = await memberOrNull();
  if (!me) return { ok: false, error: 'Войдите в аккаунт' };
  const [ev] = await db()<{ id: number; starts_at: Date }[]>`
    select id, starts_at from events where id = ${eventId} and id = (select max(id) from events)`;
  if (!ev) return { ok: false, error: 'Сбор не найден' };
  if (ev.starts_at.getTime() + EVENT_OPEN_MS < Date.now()) return { ok: false, error: 'Сбор уже прошёл' };

  const removed = await db()`delete from event_attendees where event_id = ${ev.id} and user_id = ${me.id} returning 1`;
  if (removed.length === 0) {
    await db()`insert into event_attendees (event_id, user_id) values (${ev.id}, ${me.id}) on conflict do nothing`;
  }
  revalidatePath('/');
  revalidatePath('/top');
  return { ok: true };
}

export async function toggleRespect(arrestId: number): Promise<Result> {
  const me = await memberOrNull();
  if (!me) return { ok: false, error: 'Войдите в аккаунт' };
  if (!Number.isSafeInteger(arrestId)) return { ok: false, error: 'Нет такого дела' };
  const [live] = await db()`select 1 from arrests where id = ${arrestId} and deleted_at is null`;
  if (!live) return { ok: false, error: 'Дело удалено' };

  const removed = await db()`delete from arrest_respects where arrest_id = ${arrestId} and user_id = ${me.id} returning 1`;
  if (removed.length === 0) {
    await db()`insert into arrest_respects (arrest_id, user_id) values (${arrestId}, ${me.id}) on conflict do nothing`;
  }
  revalidatePath('/');
  return { ok: true };
}

export async function deleteArrest(arrestId: number): Promise<Result> {
  const me = await staffWith('deleteContent');
  if (!me) return { ok: false, error: 'Удалять дела могут Moderator и выше' };
  if (!Number.isSafeInteger(arrestId)) return { ok: false, error: 'Нет такого дела' };
  const [row] = await db()<{ image_path: string }[]>`
    update arrests set deleted_at = now(), deleted_by = ${me.id}
    where id = ${arrestId} and deleted_at is null
    returning image_path`;
  if (!row) return { ok: false, error: 'Дело уже удалено' };
  await removeImage(row.image_path).catch(() => {});
  revalidatePath('/');
  revalidatePath('/top');
  return { ok: true };
}
