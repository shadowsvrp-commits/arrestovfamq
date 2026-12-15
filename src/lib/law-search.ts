// Поиск по статьям прямо в браузере: номера, слова в любой форме, ошибка раскладки.

export const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е');

const SKIP = new Set(['ст', 'ст.', 'статья', 'статьи', 'статью', 'ч', 'ч.', 'часть', 'п', 'п.', 'пункт']);
const NUM_RE = /^\d+(?:\.\d+)*\.?$/;

/** «оружием» → «оруж»: грубая основа слова, чтобы находить любые падежи. */
function stem(w: string): string {
  if (w.length > 6) return w.slice(0, w.length - 2);
  if (w.length > 4) return w.slice(0, w.length - 1);
  return w;
}

export type Query = { codes: string[]; nums: string[]; words: string[] };

/** codeAliases: «ук» → «УК», «конст» → «Конст.» */
export function parseQuery(raw: string, codeAliases: Map<string, string>): Query {
  const q: Query = { codes: [], nums: [], words: [] };
  for (const t0 of norm(raw).split(/[\s,;]+/)) {
    const t = t0.replace(/^[«"(]+|[»")!?:]+$/g, '');
    if (!t || SKIP.has(t) || /^[чп]\.?\d+$/.test(t)) continue;
    const code = codeAliases.get(t.replace(/\.$/, ''));
    if (code) q.codes.push(code);
    else if (NUM_RE.test(t)) q.nums.push(t.replace(/\.$/, ''));
    else q.words.push(stem(t));
  }
  return q;
}

export const isEmptyQuery = (q: Query) => q.nums.length === 0 && q.words.length === 0 && q.codes.length === 0;

/** 12.8 подходит к 12.8 и 12.8.1, но не к 12.80. */
export const numMatches = (num: string, want: string) => num === want || num.startsWith(want + '.');

const EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`";
const RU = 'йцукенгшщзхъфывапролджэячсмитьбюё';

/** «jhe;bt» → «оружие», если человек забыл переключить раскладку. */
export function fixLayout(s: string): string | null {
  if (!/[a-z]/i.test(s)) return null;
  let out = '';
  for (const ch of s.toLowerCase()) {
    const i = EN.indexOf(ch);
    out += i >= 0 ? RU[i] : ch;
  }
  return out;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Регулярка для подсветки найденных основ (е/ё не различаем). */
export function highlightRe(words: string[]): RegExp | null {
  const parts = words.filter((w) => w.length >= 2).map((w) => esc(w).replace(/е/g, '[её]'));
  return parts.length ? new RegExp(`(${parts.join('|')})`, 'gi') : null;
}
