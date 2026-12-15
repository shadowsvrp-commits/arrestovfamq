'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { memberOrNull, staffWith } from '@/lib/guard';
import { db } from '@/lib/db';
import { isLawKey, LAWS_TAG, recordLawHit } from '@/lib/laws';
import { ALL_SERVERS, isLawServer } from '@/lib/laws-meta';
import { LAW_TEXT_MAX, parseLawText } from '@/lib/laws-parse';
import { cleanDownloadUrl } from '@/lib/settings';
import { cleanLine } from '@/lib/text';

export type LawImportState = { ok?: string; error?: string } | undefined;

const CODE_RE = /^[A-Za-zА-Яа-яЁё0-9 .-]{1,16}$/;

/** Админ вставляет текст свода с форума — сайт разбивает его на статьи и заменяет старую версию. */
export async function importLaws(_prev: LawImportState, form: FormData): Promise<LawImportState> {
  const me = await staffWith('laws');
  if (!me) return { error: 'Нет доступа' };

  const server = String(form.get('server') ?? '');
  const code = cleanLine(form.get('code'), 16);
  const name = cleanLine(form.get('name'), 160);
  const url = cleanDownloadUrl(form.get('url'));
  const text = String(form.get('text') ?? '');

  if (server !== ALL_SERVERS && !isLawServer(server)) return { error: 'Выберите сервер' };
  if (!CODE_RE.test(code)) return { error: 'Сокращение: до 16 букв или цифр, например УК' };
  if (!name || name.length > 160) return { error: 'Название: от 1 до 160 символов' };
  if (url === null) return { error: 'Ссылка на источник должна начинаться с https://' };
  if (text.trim().length < 20) return { error: 'Вставьте текст закона' };
  if (text.length > LAW_TEXT_MAX) return { error: 'Текст слишком большой — загрузите свод по частям' };

  const articles = parseLawText(text);
  if (articles.length === 0) {
    return { error: 'Не нашёл статей. Нужны строки вида «Статья 12.8 …» или «12.8 …»' };
  }

  const [{ sort }] = await db()<{ sort: number }[]>`
    select coalesce((select sort from law_docs where code = ${code} order by id limit 1), 100) as sort`;

  await db().begin(async (tx) => {
    const [doc] = await tx<{ id: number }[]>`
      insert into law_docs (server, code, name, source_url, sort, updated_by)
      values (${server}, ${code}, ${name}, ${url || null}, ${sort}, ${me.id})
      on conflict (server, code) do update
        set name = excluded.name, source_url = excluded.source_url,
            updated_at = now(), updated_by = excluded.updated_by
      returning id`;
    await tx`delete from law_articles where doc_id = ${doc.id}`;
    const rows = articles.map((a, i) => ({ doc_id: doc.id, pos: i + 1, ...a }));
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500);
      await tx`insert into law_articles ${tx(chunk, 'doc_id', 'pos', 'num', 'title', 'chapter', 'body')}`;
    }
  });

  updateTag(LAWS_TAG);
  revalidatePath('/admin');
  const first = articles[0].num;
  const last = articles[articles.length - 1].num;
  return { ok: `${code} для «${server}»: загружено статей — ${articles.length} (с ${first} по ${last})` };
}

export async function deleteLawDoc(id: number): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await staffWith('laws');
  if (!me) return { ok: false, error: 'Нет доступа' };
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, error: 'Неверные данные' };
  await db()`delete from law_docs where id = ${id}`;
  updateTag(LAWS_TAG);
  revalidatePath('/admin');
  return { ok: true };
}


/** Есть ли такой свод вообще (на любом сервере): чтобы в избранное не попадал мусор. */
async function codeExists(code: string) {
  const [r] = await db()<{ ok: number }[]>`select 1 as ok from law_docs where code = ${code} limit 1`;
  return !!r;
}

/** Добавить статью в избранное или убрать. Возвращает новое состояние. */
export async function toggleLawFav(code: unknown, num: unknown): Promise<{ ok: boolean; fav?: boolean; error?: string }> {
  const me = await memberOrNull();
  if (!me) return { ok: false, error: 'Нет доступа' };
  if (!isLawKey(code, num) || !(await codeExists(code as string))) return { ok: false, error: 'Нет такой статьи' };
  const c = code as string;
  const n = num as string;
  const gone = await db()`delete from law_favs where user_id = ${me.id} and code = ${c} and num = ${n} returning 1`;
  if (gone.length) return { ok: true, fav: false };
  const [{ count }] = await db()<{ count: number }[]>`select count(*)::int as count from law_favs where user_id = ${me.id}`;
  if (count >= 100) return { ok: false, error: 'В избранном уже 100 статей — уберите лишние' };
  await db()`insert into law_favs (user_id, code, num) values (${me.id}, ${c}, ${n}) on conflict do nothing`;
  await recordLawHit(me.id, c, n);
  return { ok: true, fav: true };
}

/** Закрепить статью в быстром доступе для всей семьи (уровень «законы» в админке). */
export async function toggleLawPin(code: unknown, num: unknown): Promise<{ ok: boolean; pinned?: boolean; error?: string }> {
  const me = await staffWith('laws');
  if (!me) return { ok: false, error: 'Закреплять может админ с правом на законы' };
  if (!isLawKey(code, num) || !(await codeExists(code as string))) return { ok: false, error: 'Нет такой статьи' };
  const c = code as string;
  const n = num as string;
  const gone = await db()`delete from law_pins where code = ${c} and num = ${n} returning 1`;
  if (gone.length) return { ok: true, pinned: false };
  const [{ count }] = await db()<{ count: number }[]>`select count(*)::int as count from law_pins`;
  if (count >= 40) return { ok: false, error: 'Закреплено уже 40 статей' };
  await db()`insert into law_pins (code, num, pinned_by) values (${c}, ${n}, ${me.id}) on conflict do nothing`;
  return { ok: true, pinned: true };
}

/** Человек скопировал, открыл по ссылке или отправил статью — для «Чаще всего в семье». */
export async function lawUsed(code: unknown, num: unknown): Promise<void> {
  const me = await memberOrNull();
  if (!me || !isLawKey(code, num)) return;
  await recordLawHit(me.id, code as string, num as string);
}
