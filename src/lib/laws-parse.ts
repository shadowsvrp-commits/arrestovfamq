// Разбор текста закона, скопированного с форума, на статьи.
// Чистая функция без зависимостей: её же использует скрипт начальной загрузки (scripts/seed-laws.mjs).

export type ParsedArticle = { num: string; title: string; chapter: string; body: string };

export const LAW_TEXT_MAX = 400_000;
const MAX_ARTICLES = 2000;
const NUM_MAX = 24;
const TITLE_MAX = 600;
const CHAPTER_MAX = 300;
const BODY_MAX = 20_000;

// «Статья 12.8.1 Название» / «Ст. 5. Название»
const ARTICLE_RE = /^(?:статья|ст\.)\s*(\d+(?:\.\d+)*)\.?(?:\s+|$)(.*)$/i;
// «12.8.1 Текст» / «1.4. Текст» — для сводов без слова «Статья» (правила, часть кодексов)
const NUMBERED_RE = /^(\d+(?:\.\d+)+)\.?\s+(.+)$/;
// «ГЛАВА V. Название» / «Раздел 1.»
const CHAPTER_RE = /^(?:глава|раздел)\s+([IVXLCDM]+|\d+)\b\.?\s*(.*)$/i;

/** Убирает разметку форума (BB-коды, markdown), невидимые символы и лишние пробелы. */
export function cleanLawText(raw: string): string[] {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[​-‏⁠﻿]/g, '')
    .replace(/ /g, ' ')
    .replace(/\[img[^\]]*\][\s\S]*?\[\/img\]/gi, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[\/?[a-z]+(?:=[^\]]*)?\]/gi, '')
    .replace(/\*\*|__/g, '')
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .filter((l) => l !== '' && l !== '---');
}

const cut = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s);

export function parseLawText(raw: string): ParsedArticle[] {
  const lines = cleanLawText(raw.slice(0, LAW_TEXT_MAX));
  const byArticle = lines.filter((l) => ARTICLE_RE.test(l)).length >= 2;

  const out: ParsedArticle[] = [];
  let chapter = '';
  let chapterOpen = false; // «Глава 1.» без названия — название будет на следующей строке
  let cur: { num: string; title: string; chapter: string; lines: string[] } | null = null;

  const flush = () => {
    if (!cur) return;
    out.push({
      num: cut(cur.num, NUM_MAX),
      title: cut(cur.title, TITLE_MAX),
      chapter: cut(cur.chapter, CHAPTER_MAX),
      body: cut(cur.lines.join('\n'), BODY_MAX),
    });
    cur = null;
  };

  for (const line of lines) {
    if (out.length >= MAX_ARTICLES) break;

    const ch = CHAPTER_RE.exec(line);
    if (ch && line.length <= 200) {
      flush();
      chapter = line.replace(/\.$/, '');
      chapterOpen = ch[2] === '';
      continue;
    }

    const head = byArticle ? ARTICLE_RE.exec(line) : NUMBERED_RE.exec(line);
    if (head) {
      flush();
      chapterOpen = false;
      const rest = head[2].replace(/^[.:—–-]\s*/, '').trim();
      cur = byArticle
        ? { num: head[1], title: rest, chapter, lines: [] }
        : { num: head[1], title: '', chapter, lines: [rest] };
      continue;
    }

    if (chapterOpen && !cur) {
      chapter = `${chapter}. ${line.replace(/\.$/, '')}`;
      chapterOpen = false;
      continue;
    }
    chapterOpen = false;
    if (cur) cur.lines.push(line);
    // Текст до первой статьи (шапка темы, преамбула) пропускаем.
  }
  flush();
  return out;
}
