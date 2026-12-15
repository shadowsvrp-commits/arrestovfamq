'use server';

import { randomInt } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { getCurrentUser, type CurrentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { fromMskInput } from '@/lib/format';
import { hashPassword } from '@/lib/password';
import { isRole, isTreeRole } from '@/lib/roles';
import { cleanDownloadUrl } from '@/lib/settings';
import type { FormState } from './auth';

type Res = { ok: true } | { ok: false; error: string };

/** Любое действие админки начинается с проверки роли на сервере. */
async function requireAdmin(): Promise<CurrentUser | null> {
  const me = await getCurrentUser();
  return me && me.role === 'admin' ? me : null;
}

const DENIED = { ok: false, error: 'Нет доступа' } as const;
const toId = (v: unknown) => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

// ───────── Аккаунты ─────────

export async function setUserRole(userId: number, role: string): Promise<Res> {
  const me = await requireAdmin();
  if (!me) return DENIED;
  if (!toId(userId) || !isRole(role)) return { ok: false, error: 'Неверные данные' };
  if (userId === me.id) return { ok: false, error: 'Свою роль менять нельзя' };
  const rows = await db()`update users set role = ${role} where id = ${userId} returning 1`;
  if (rows.length === 0) return { ok: false, error: 'Аккаунт не найден' };
  revalidatePath('/', 'layout');
  return { ok: true };
}

export async function setVideoAccess(userId: number, on: boolean): Promise<Res> {
  const me = await requireAdmin();
  if (!me) return DENIED;
  if (!toId(userId)) return { ok: false, error: 'Неверные данные' };
  await db()`update users set can_publish_video = ${on === true} where id = ${userId}`;
  revalidatePath('/admin');
  revalidatePath('/video');
  return { ok: true };
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

export async function resetPassword(userId: number): Promise<{ ok: true; password: string } | { ok: false; error: string }> {
  const me = await requireAdmin();
  if (!me) return DENIED;
  if (!toId(userId)) return { ok: false, error: 'Неверные данные' };
  if (userId === me.id) return { ok: false, error: 'Свой пароль меняйте через «Сменить пароль»' };
  const password = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  const hash = await hashPassword(password);
  const rows = await db()`update users set password_hash = ${hash} where id = ${userId} returning 1`;
  if (rows.length === 0) return { ok: false, error: 'Аккаунт не найден' };
  await db()`delete from sessions where user_id = ${userId}`;
  return { ok: true, password };
}

// ───────── Сбор ─────────

export async function saveEvent(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requireAdmin();
  if (!me) return { error: 'Нет доступа' };
  const title = String(form.get('title') ?? '').trim().replace(/\s+/g, ' ');
  const startsAt = fromMskInput(String(form.get('when') ?? ''));
  const mode = form.get('mode') === 'new' ? 'new' : 'update';
  if (!title || title.length > 60) return { error: 'Название: от 1 до 60 символов' };
  if (!startsAt) return { error: 'Укажите дату и время' };

  const [current] = await db()<{ id: number }[]>`select id from events order by id desc limit 1`;
  if (mode === 'update' && current) {
    await db()`update events set title = ${title}, starts_at = ${startsAt} where id = ${current.id}`;
  } else {
    await db()`insert into events (title, starts_at, created_by) values (${title}, ${startsAt}, ${me.id})`;
  }
  revalidatePath('/');
  revalidatePath('/admin');
  return { ok: mode === 'new' || !current ? 'Новый сбор создан, список участников пуст' : 'Сбор обновлён' };
}

// ───────── Древо ─────────

async function wouldCycle(nodeId: number, parentId: number | null): Promise<boolean> {
  if (parentId === null) return false;
  if (parentId === nodeId) return true;
  const [row] = await db()<{ hit: boolean }[]>`
    with recursive up as (
      select id, parent_id from tree_nodes where id = ${parentId}
      union all
      select t.id, t.parent_id from tree_nodes t join up on t.id = up.parent_id
    )
    select exists (select 1 from up where id = ${nodeId}) as hit`;
  return row?.hit ?? false;
}

function readNode(form: FormData) {
  const nick = String(form.get('nick') ?? '').trim().replace(/\s+/g, ' ');
  const role = String(form.get('role') ?? '');
  const parentRaw = String(form.get('parent') ?? '');
  const parentId = parentRaw === '' ? null : toId(parentRaw);
  return { nick, role, parentId, parentBad: parentRaw !== '' && parentId === null };
}

export async function addNode(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requireAdmin();
  if (!me) return { error: 'Нет доступа' };
  const { nick, role, parentId, parentBad } = readNode(form);
  if (!nick || nick.length > 32) return { error: 'Ник: от 1 до 32 символов' };
  if (!isTreeRole(role) || parentBad) return { error: 'Неверные данные' };
  if (parentId !== null) {
    const [p] = await db()`select 1 from tree_nodes where id = ${parentId}`;
    if (!p) return { error: 'Руководитель не найден' };
  }
  await db()`
    insert into tree_nodes (nick, role, parent_id, position)
    values (${nick}, ${role}, ${parentId}, (select coalesce(max(position), 0) + 1 from tree_nodes))`;
  revalidatePath('/staff');
  revalidatePath('/admin');
  return { ok: `${nick} добавлен в древо` };
}

export async function updateNode(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requireAdmin();
  if (!me) return { error: 'Нет доступа' };
  const id = toId(form.get('id'));
  const { nick, role, parentId, parentBad } = readNode(form);
  if (!id || !isTreeRole(role) || parentBad) return { error: 'Неверные данные' };
  if (!nick || nick.length > 32) return { error: 'Ник: от 1 до 32 символов' };
  if (await wouldCycle(id, parentId)) return { error: 'Нельзя подчинить участника его же подчинённому' };
  const rows = await db()`
    update tree_nodes set nick = ${nick}, role = ${role}, parent_id = ${parentId} where id = ${id} returning 1`;
  if (rows.length === 0) return { error: 'Участник не найден' };
  revalidatePath('/staff');
  revalidatePath('/admin');
  return { ok: 'Сохранено' };
}

export async function deleteNode(id: number): Promise<Res> {
  const me = await requireAdmin();
  if (!me) return DENIED;
  if (!toId(id)) return { ok: false, error: 'Неверные данные' };
  // Подчинённые переходят к руководителю удалённого участника.
  await db().begin(async (tx) => {
    const [node] = await tx<{ parent_id: number | null }[]>`select parent_id from tree_nodes where id = ${id} for update`;
    if (!node) return;
    await tx`update tree_nodes set parent_id = ${node.parent_id} where parent_id = ${id}`;
    await tx`delete from tree_nodes where id = ${id}`;
  });
  revalidatePath('/staff');
  revalidatePath('/admin');
  return { ok: true };
}

// ───────── Лаунчер ─────────

export async function saveLauncherUrl(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await requireAdmin();
  if (!me) return { error: 'Нет доступа' };
  const url = cleanDownloadUrl(form.get('url'));
  if (url === null) return { error: 'Нужна ссылка, которая начинается с https://' };
  if (url === '') {
    await db()`delete from settings where key = 'launcher_url'`;
  } else {
    await db()`
      insert into settings (key, value) values ('launcher_url', ${url})
      on conflict (key) do update set value = excluded.value, updated_at = now()`;
  }
  revalidatePath('/', 'layout');
  return { ok: url ? 'Ссылка сохранена — кнопка «Скачать лаунчер» видна всем' : 'Ссылка убрана' };
}
