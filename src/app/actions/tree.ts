'use server';

import { revalidatePath } from 'next/cache';
import type postgres from 'postgres';
import { db } from '@/lib/db';
import { staffWith } from '@/lib/guard';
import { isRole } from '@/lib/roles';
import { cleanLine } from '@/lib/text';
import type { FormState } from './auth';

type Res = { ok: true } | { ok: false; error: string };
const DENIED = { ok: false, error: 'Древо меняют Admin и выше' } as const;

const toId = (v: unknown) => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

type Sql = postgres.TransactionSql<Record<string, unknown>>;

/** Узел parentId лежит внутри ветки nodeId (или это он сам)? */
async function insideBranch(tx: Sql, nodeId: number, parentId: number | null): Promise<boolean> {
  if (parentId === null) return false;
  if (parentId === nodeId) return true;
  const [row] = await tx<{ hit: boolean }[]>`
    with recursive up as (
      select id, parent_id from tree_nodes where id = ${parentId}
      union all
      select t.id, t.parent_id from tree_nodes t join up on t.id = up.parent_id
    )
    select exists (select 1 from up where id = ${nodeId}) as hit`;
  return row?.hit ?? false;
}

const refresh = () => {
  revalidatePath('/staff');
  revalidatePath('/admin');
};

/** Добавить или изменить участника древа: кто (аккаунт или просто ник), роль, должность, заметка, руководитель. */
export async function saveNode(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await staffWith('tree');
  if (!me) return { error: DENIED.error };
  const id = form.get('id') ? toId(form.get('id')) : null;
  if (form.get('id') && !id) return { error: 'Неверные данные' };
  const userId = form.get('user') ? toId(form.get('user')) : null;
  let nick = cleanLine(form.get('nick'), 32);
  const role = String(form.get('role') ?? '');
  const title = cleanLine(form.get('title'), 40) || null;
  const note = cleanLine(form.get('note'), 160) || null;
  const parentRaw = String(form.get('parent') ?? '');
  const parentId = parentRaw === '' ? null : toId(parentRaw);

  if (!isRole(role)) return { error: 'Выберите роль' };
  if (parentRaw !== '' && parentId === null) return { error: 'Неверный руководитель' };
  if (title && title.length > 40) return { error: 'Должность — до 40 символов' };
  if (note && note.length > 160) return { error: 'Заметка — до 160 символов' };
  if (userId) {
    const [u] = await db()<{ nick: string }[]>`select nick from users where id = ${userId}`;
    if (!u) return { error: 'Аккаунт не найден' };
    nick ||= u.nick;
  }
  if (!nick || nick.length > 32) return { error: 'Ник: от 1 до 32 символов' };

  return db().begin(async (tx) => {
    await tx`lock table tree_nodes in share row exclusive mode`;
    if (parentId !== null) {
      const [p] = await tx`select 1 from tree_nodes where id = ${parentId}`;
      if (!p) return { error: 'Руководитель не найден' };
    }
    if (id === null) {
      await tx`
        insert into tree_nodes (nick, role, user_id, title, note, parent_id, position)
        values (${nick}, ${role}, ${userId}, ${title}, ${note}, ${parentId},
                (select coalesce(max(position), 0) + 1 from tree_nodes where parent_id is not distinct from ${parentId}))`;
      refresh();
      return { ok: `${nick} добавлен в древо` };
    }
    const [cur] = await tx<{ parent_id: number | null }[]>`select parent_id from tree_nodes where id = ${id}`;
    if (!cur) return { error: 'Участник не найден' };
    if (await insideBranch(tx, id, parentId)) return { error: 'Нельзя подчинить участника его же подчинённому' };
    const moved = cur.parent_id !== parentId;
    await tx`
      update tree_nodes set nick = ${nick}, role = ${role}, user_id = ${userId}, title = ${title}, note = ${note},
        parent_id = ${parentId},
        position = case when ${moved} then
          (select coalesce(max(position), 0) + 1 from tree_nodes where parent_id is not distinct from ${parentId})
          else position end
      where id = ${id}`;
    refresh();
    return { ok: 'Сохранено' };
  });
}

/**
 * Перетаскивание: поставить узел перед/после другого (тот же руководитель) или подчинить ему.
 * where = 'root' — в верхний ряд, в конец.
 */
export async function moveNode(id: number, targetId: number | null, where: 'before' | 'after' | 'inside' | 'root'): Promise<Res> {
  const me = await staffWith('tree');
  if (!me) return DENIED;
  if (!toId(id) || !['before', 'after', 'inside', 'root'].includes(where)) return { ok: false, error: 'Неверные данные' };
  if (where !== 'root' && !toId(targetId)) return { ok: false, error: 'Неверные данные' };
  if (targetId === id) return { ok: true };

  return db().begin(async (tx): Promise<Res> => {
    await tx`lock table tree_nodes in share row exclusive mode`;
    const [node] = await tx`select 1 from tree_nodes where id = ${id}`;
    if (!node) return { ok: false, error: 'Участник не найден' };

    let parentId: number | null = null;
    if (where !== 'root') {
      const [t] = await tx<{ parent_id: number | null }[]>`select parent_id from tree_nodes where id = ${targetId}`;
      if (!t) return { ok: false, error: 'Куда переносить — не найдено' };
      parentId = where === 'inside' ? targetId : t.parent_id;
    }
    if (await insideBranch(tx, id, parentId)) return { ok: false, error: 'Нельзя подчинить участника его же подчинённому' };

    const siblings = (
      await tx<{ id: number }[]>`
        select id from tree_nodes where parent_id is not distinct from ${parentId} and id <> ${id}
        order by position, id`
    ).map((r) => r.id);
    let at = siblings.length;
    if (where === 'before' || where === 'after') {
      const i = siblings.indexOf(targetId!);
      at = i < 0 ? siblings.length : where === 'before' ? i : i + 1;
    }
    siblings.splice(at, 0, id);
    await tx`update tree_nodes set parent_id = ${parentId} where id = ${id}`;
    await tx`
      update tree_nodes t set position = o.pos
      from unnest(${siblings}::bigint[]) with ordinality as o(id, pos)
      where t.id = o.id`;
    refresh();
    return { ok: true };
  });
}

export async function deleteNode(id: number): Promise<Res> {
  const me = await staffWith('tree');
  if (!me) return DENIED;
  if (!toId(id)) return { ok: false, error: 'Неверные данные' };
  // Подчинённые переходят к руководителю удалённого участника.
  await db().begin(async (tx) => {
    await tx`lock table tree_nodes in share row exclusive mode`;
    const [node] = await tx<{ parent_id: number | null }[]>`select parent_id from tree_nodes where id = ${id}`;
    if (!node) return;
    await tx`
      update tree_nodes set parent_id = ${node.parent_id},
        position = position + (select coalesce(max(position), 0) from tree_nodes where parent_id is not distinct from ${node.parent_id})
      where parent_id = ${id}`;
    await tx`delete from tree_nodes where id = ${id}`;
  });
  refresh();
  return { ok: true };
}
