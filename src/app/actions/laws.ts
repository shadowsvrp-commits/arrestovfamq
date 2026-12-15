'use server';

import { revalidatePath, updateTag } from 'next/cache';
import { getCurrentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { LAWS_TAG } from '@/lib/laws';
import { ALL_SERVERS, isLawServer } from '@/lib/laws-meta';
import { LAW_TEXT_MAX, parseLawText } from '@/lib/laws-parse';
import { cleanDownloadUrl } from '@/lib/settings';
import { cleanLine } from '@/lib/text';

export type LawImportState = { ok?: string; error?: string } | undefined;

const CODE_RE = /^[A-Za-zА-Яа-яЁё0-9 .-]{1,16}$/;

/** Админ вставляет текст свода с форума — сайт разбивает его на статьи и заменяет старую версию. */
export async function importLaws(_prev: LawImportState, form: FormData): Promise<LawImportState> {
  const me = await getCurrentUser();
  if (!me || me.role !== 'admin') return { error: 'Нет доступа' };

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
  const me = await getCurrentUser();
  if (!me || me.role !== 'admin') return { ok: false, error: 'Нет доступа' };
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, error: 'Неверные данные' };
  await db()`delete from law_docs where id = ${id}`;
  updateTag(LAWS_TAG);
  revalidatePath('/admin');
  return { ok: true };
}
