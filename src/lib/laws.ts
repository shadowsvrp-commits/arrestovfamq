import 'server-only';
import { unstable_cache } from 'next/cache';
import { db } from './db';
import { ALL_SERVERS, BASE_SERVER, type LawArticle, type LawDoc, type LawRef, type LawServer } from './laws-meta';

export const LAWS_TAG = 'laws';

type DocRow = { id: number; server: string; code: string; name: string; source_url: string | null; sort: number; n: number };

const loadDocs = unstable_cache(
  async (): Promise<DocRow[]> =>
    db()<DocRow[]>`
      select d.id, d.server, d.code, d.name, d.source_url, d.sort,
             (select count(*) from law_articles a where a.doc_id = d.id)::int as n
      from law_docs d
      order by d.sort, d.code`,
  ['law-docs'],
  { tags: [LAWS_TAG], revalidate: 3600 },
);

const loadArticles = unstable_cache(
  async (docId: number): Promise<LawArticle[]> => {
    const rows = await db()<{ num: string; title: string; chapter: string; body: string }[]>`
      select num, title, chapter, body from law_articles where doc_id = ${docId} order by pos`;
    return rows.map((r) => ({ doc: docId, num: r.num, title: r.title, chapter: r.chapter, body: r.body }));
  },
  ['law-articles'],
  { tags: [LAWS_TAG], revalidate: 3600 },
);

/**
 * Своды для сервера: свой свод сервера, иначе базовая редакция, плюс общие правила проекта.
 * Порядок — как задан в базе (sort).
 */
export async function getLawDocs(server: LawServer): Promise<LawDoc[]> {
  const rows = await loadDocs();
  const pick = new Map<string, DocRow>();
  const rank = (s: string) => (s === server ? 0 : s === ALL_SERVERS ? 1 : s === BASE_SERVER ? 2 : 9);
  for (const r of rows) {
    if (rank(r.server) === 9) continue;
    const had = pick.get(r.code);
    if (!had || rank(r.server) < rank(had.server)) pick.set(r.code, r);
  }
  return rows
    .filter((r) => pick.get(r.code) === r)
    .map((r) => ({
      id: r.id,
      server: r.server,
      code: r.code,
      name: r.name,
      url: r.source_url,
      count: r.n,
      fallback: r.server !== server && r.server !== ALL_SERVERS,
    }));
}

export async function getLawArticles(docs: LawDoc[]): Promise<LawArticle[]> {
  const parts = await Promise.all(docs.map((d) => loadArticles(d.id)));
  return parts.flat();
}

/** Статьи УК и АК сервера для подсказок в постановлениях (без текста). */
export async function getLawRefs(server: LawServer): Promise<LawRef[]> {
  const docs = (await getLawDocs(server)).filter((d) => d.code === 'УК' || d.code === 'АК');
  const arts = await getLawArticles(docs);
  const codeOf = new Map(docs.map((d) => [d.id, d.code]));
  return arts.map((a) => ({ code: codeOf.get(a.doc) ?? '', num: a.num, title: a.title }));
}

/** Все загруженные своды — для админки. */
export async function getAllLawDocs() {
  return db()<{ id: number; server: string; code: string; name: string; n: number; updated_at: Date }[]>`
    select d.id, d.server, d.code, d.name, d.updated_at,
           (select count(*) from law_articles a where a.doc_id = d.id)::int as n
    from law_docs d
    order by case when d.server = ${ALL_SERVERS} then 0 else 1 end, d.server, d.sort, d.code`;
}

/** Одна статья свода сервера по сокращению и номеру (без учёта регистра сокращения). */
export async function findLawArticle(server: LawServer, code: string, num: string) {
  const doc = (await getLawDocs(server)).find((d) => d.code.toLowerCase() === code.toLowerCase());
  if (!doc) return null;
  const arts = await getLawArticles([doc]);
  const a = arts.find((x) => x.num === num) ?? arts.find((x) => x.num.replace(/\.$/, '') === num.replace(/\.$/, ''));
  return a ? { code: doc.code, num: a.num, title: a.title, chapter: a.chapter, body: a.body, docName: doc.name, url: doc.url, server: doc.server } : null;
}

export type LawKey = { code: string; num: string };
export type LawQuick = { favs: LawKey[]; pins: LawKey[]; popular: (LawKey & { n: number })[] };

/** Быстрый доступ: моё избранное, закреплённое руководством и чаще всего открываемое семьёй за 30 дней. */
export async function getLawQuick(userId: number): Promise<LawQuick> {
  const [favs, pins, popular] = await Promise.all([
    db()<LawKey[]>`select code, num from law_favs where user_id = ${userId} order by created_at desc limit 100`,
    db()<LawKey[]>`select code, num from law_pins order by created_at limit 40`,
    db()<(LawKey & { n: number })[]>`
      select code, num, count(*)::int as n from law_hits
      where day > current_date - 30
      group by code, num
      order by n desc, max(day) desc
      limit 12`,
  ]);
  return { favs: [...favs], pins: [...pins], popular: [...popular] };
}

const LAW_CODE_RE = /^[A-Za-zА-Яа-яЁё0-9 .-]{1,16}$/;
const LAW_NUM_RE = /^[0-9A-Za-zА-Яа-яЁё.\-]{1,24}$/;
export const isLawKey = (code: unknown, num: unknown): boolean =>
  typeof code === 'string' && typeof num === 'string' && LAW_CODE_RE.test(code) && LAW_NUM_RE.test(num);

/** Отметить, что человек пользовался статьёй (раз в день). */
export async function recordLawHit(userId: number, code: string, num: string) {
  if (!isLawKey(code, num)) return;
  await db()`insert into law_hits (user_id, code, num) values (${userId}, ${code}, ${num}) on conflict do nothing`;
}
