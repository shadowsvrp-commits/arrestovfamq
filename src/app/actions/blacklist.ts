'use server';

import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { memberOrNull } from '@/lib/guard';
import { isServer } from '@/lib/servers';
import { mayBlacklistAdd, mayBlacklistDelete } from '@/lib/staff';
import { cleanLine } from '@/lib/text';
import type { FormState } from './auth';

const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} _.'-]{1,39}$/u;

function cleanProof(v: unknown): string | null | false {
  const s = cleanLine(v, 300);
  if (!s) return null;
  if (s.length > 300) return false;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && !u.username && !u.password ? u.toString() : false;
  } catch {
    return false;
  }
}

/** Добавить или изменить запись (id в форме — правка). */
export async function saveBlacklist(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await memberOrNull();
  if (!me || !mayBlacklistAdd(me.role, me.staffLevel)) return { error: 'Вносить в ЧС могут только Boss и Deputy Boss' };
  const id = Number(form.get('id') || 0);
  const server = String(form.get('server') ?? '');
  const name = cleanLine(form.get('name'), 40);
  const staticId = cleanLine(form.get('static_id'), 7);
  const reason = cleanLine(form.get('reason'), 300);
  const proof = cleanProof(form.get('proof'));

  if (!isServer(server)) return { error: 'Выберите сервер' };
  if (!NAME_RE.test(name)) return { error: 'Имя: от 2 до 40 символов — буквы, цифры, пробел, _ или -' };
  if (staticId && !/^\d{1,7}$/.test(staticId)) return { error: 'Статик — от 1 до 7 цифр' };
  if (reason.length < 2 || reason.length > 300) return { error: 'Причина: от 2 до 300 символов' };
  if (proof === false) return { error: 'Доказательства — ссылка, которая начинается с https://' };

  if (id) {
    if (!Number.isSafeInteger(id) || id < 1) return { error: 'Неверные данные' };
    const res = await db()`
      update blacklist set server = ${server}, name = ${name}, static_id = ${staticId || null}, reason = ${reason},
        proof_url = ${proof}
      where id = ${id}`;
    if (res.count === 0) return { error: 'Запись уже удалена' };
  } else {
    const [dup] = await db()<{ id: number }[]>`
      select id from blacklist
      where server = ${server} and (lower(name) = lower(${name}) or (${staticId || null}::text is not null and static_id = ${staticId || null}))
      limit 1`;
    if (dup) return { error: 'Этот человек уже в ЧС этого сервера' };
    await db()`
      insert into blacklist (server, name, static_id, reason, proof_url, added_by)
      values (${server}, ${name}, ${staticId || null}, ${reason}, ${proof}, ${me.id})`;
  }
  revalidatePath('/blacklist');
  return { ok: id ? 'Запись изменена' : `${name} внесён в ЧС (${server})` };
}

export async function deleteBlacklist(id: number): Promise<{ ok: boolean; error?: string }> {
  const me = await memberOrNull();
  if (!me || !mayBlacklistDelete(me.role, me.staffLevel)) return { ok: false, error: 'Нет доступа' };
  if (!Number.isSafeInteger(id) || id < 1) return { ok: false, error: 'Неверные данные' };
  await db()`delete from blacklist where id = ${id}`;
  revalidatePath('/blacklist');
  return { ok: true };
}
