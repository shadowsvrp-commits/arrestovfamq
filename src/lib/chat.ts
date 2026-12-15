/** Общие для сервера и браузера правила чата: длина сообщения и разбор текста на ссылки, @упоминания и статьи. */

export const CHAT_MAX = 1000;

export type ChatPart =
  | { t: 'text'; v: string }
  | { t: 'link'; href: string; v: string }
  | { t: 'mention'; nick: string; v: string }
  | { t: 'law'; code: string; num: string; v: string };

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Готовит разборщик под своды сервера. Узнаёт «УК 12.8», «ст. 12.8 УК», «ч. 2 ст. 12.8 УК», «12.8 УК»,
 * ссылки http(s) и @ник (только существующие ники). Без lookbehind — для старых Safari.
 */
export function chatParser(codes: string[], nicks: Iterable<string>) {
  const canon = new Map(codes.map((c) => [c.toLowerCase(), c]));
  const known = new Map<string, string>();
  for (const n of nicks) known.set(n.toLowerCase(), n);
  const C = codes.length ? [...codes].sort((a, b) => b.length - a.length).map(esc).join('|') : '(?!)';
  const NUM = '\\d+(?:\\.\\d+)*';
  const re = new RegExp(
    [
      '(?<url>https?:\\/\\/[^\\s<>"\']+)',
      '(?<mpre>^|[^A-Za-z0-9_.@])@(?<nick>[A-Za-z0-9_]{3,24})(?![A-Za-z0-9_])',
      `(?<bpre>^|[^\\p{L}\\d])(?<b>(?:ч\\.?\\s*\\d+\\s*)?ст\\.?\\s*(?<n1>${NUM})\\s*(?<c1>${C}))(?![\\p{L}])`,
      `(?<apre>^|[^\\p{L}\\d])(?<a>(?<c2>${C})\\s*(?:ст\\.?\\s*)?(?<n2>${NUM}))(?![\\d])`,
      `(?<cpre>^|[^\\p{L}\\d.])(?<c>(?<n3>\\d+(?:\\.\\d+)+)\\s*(?<c3>${C}))(?![\\p{L}])`,
    ].join('|'),
    'giu',
  );

  return function parse(text: string): ChatPart[] {
    const out: ChatPart[] = [];
    let last = 0;
    const push = (v: string) => {
      if (!v) return;
      const prev = out.at(-1);
      if (prev?.t === 'text') prev.v += v;
      else out.push({ t: 'text', v });
    };
    re.lastIndex = 0;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      const g = m.groups!;
      let start = m.index;
      if (g.url) {
        // хвостовую пунктуацию оставляем тексту
        const url = g.url.replace(/[.,!?:;)»"']+$/, '');
        push(text.slice(last, start));
        out.push({ t: 'link', href: url, v: url.replace(/^https?:\/\//, '') });
        last = start + url.length;
        re.lastIndex = last;
        continue;
      }
      const pre = g.mpre ?? g.bpre ?? g.apre ?? g.cpre ?? '';
      start += pre.length;
      push(text.slice(last, start));
      if (g.nick !== undefined) {
        const nick = known.get(g.nick.toLowerCase());
        const v = `@${g.nick}`;
        if (nick) out.push({ t: 'mention', nick, v });
        else push(v);
        last = start + v.length;
      } else {
        const v = g.b ?? g.a ?? g.c ?? '';
        const code = canon.get((g.c1 ?? g.c2 ?? g.c3 ?? '').toLowerCase()) ?? '';
        const num = g.n1 ?? g.n2 ?? g.n3 ?? '';
        if (code && num) out.push({ t: 'law', code, num, v });
        else push(v);
        last = start + v.length;
      }
      re.lastIndex = last;
    }
    push(text.slice(last));
    return out;
  };
}

/** Упомянут ли ник в тексте (как @ник целиком). */
export function mentions(text: string, nick: string): boolean {
  return new RegExp(`(^|[^A-Za-z0-9_.@])@${esc(nick)}(?![A-Za-z0-9_])`, 'i').test(text);
}

/** Ссылка на статью в памятке. */
export const lawHref = (code: string, num: string) => `/laws?a=${encodeURIComponent(`${code}:${num}`)}`;
