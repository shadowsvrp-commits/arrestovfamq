'use client';

import { Check, ChevronDown, Copy, ExternalLink, Search, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Fragment, useDeferredValue, useMemo, useState } from 'react';
import { fixLayout, highlightRe, isEmptyQuery, norm, numMatches, parseQuery } from '@/lib/law-search';
import { BASE_SERVER, LAW_SERVERS, LAWS_COOKIE, type LawArticle, type LawDoc } from '@/lib/laws-meta';

const PAGE = 40;
const LONG = 700;

type Item = LawArticle & { code: string; hay: string; key: string };

export function LawBook({ server, docs, articles }: { server: string; docs: LawDoc[]; articles: LawArticle[] }) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [code, setCode] = useState<string>('');
  const [limit, setLimit] = useState(PAGE);
  const deferred = useDeferredValue(text);

  const docById = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs]);
  const items: Item[] = useMemo(
    () =>
      articles.map((a, i) => {
        const c = docById.get(a.doc)?.code ?? '';
        return { ...a, code: c, key: `${a.doc}-${i}`, hay: norm(`${a.num} ${a.title} ${a.chapter} ${a.body}`) };
      }),
    [articles, docById],
  );
  const aliases = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of docs) {
      m.set(norm(d.code).replace(/\.$/, ''), d.code);
    }
    m.set('конституция', docs.find((d) => d.code.startsWith('Конст'))?.code ?? 'Конст.');
    return m;
  }, [docs]);

  const result = useMemo(() => {
    const run = (raw: string) => {
      const q = parseQuery(raw, aliases);
      if (isEmptyQuery(q)) return null;
      const codes = q.codes.length ? q.codes : code ? [code] : [];
      const found = items.filter(
        (it) =>
          (codes.length === 0 || codes.includes(it.code)) &&
          q.nums.every((n) => numMatches(it.num, n)) &&
          q.words.every((w) => it.hay.includes(w)),
      );
      // Сначала точное совпадение номера и слова в названии.
      const score = (it: Item) =>
        (q.nums.some((n) => it.num === n) ? 4 : 0) + (q.words.length && q.words.every((w) => norm(it.title).includes(w)) ? 2 : 0);
      found.sort((a, b) => score(b) - score(a));
      return { q, found };
    };
    const first = run(deferred);
    if (first && first.found.length === 0) {
      const fixed = fixLayout(deferred);
      const second = fixed ? run(fixed) : null;
      if (second && second.found.length) return { ...second, fixed };
    }
    return first ? { ...first, fixed: null as string | null } : null;
  }, [deferred, aliases, items, code]);

  const browsing = !result;
  const shown = browsing ? (code ? items.filter((it) => it.code === code) : []) : result.found;
  const mark = result ? highlightRe(result.q.words) : null;
  const usesBase = docs.some((d) => d.fallback);

  function changeServer(next: string) {
    document.cookie = `${LAWS_COOKIE}=${encodeURIComponent(next)}; path=/; max-age=31536000; samesite=lax`;
    router.push(`/laws?s=${encodeURIComponent(next)}`);
  }

  function pickCode(next: string) {
    setCode(next);
    setLimit(PAGE);
  }

  return (
    <div className="lawbook">
      <div className="panel panel--pad lawbook__bar">
        <label className="field lawbook__server">
          <span className="field__label">Сервер</span>
          <select className="select" value={server} onChange={(e) => changeServer(e.target.value)}>
            {LAW_SERVERS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="field lawbook__search">
          <span className="field__label">Поиск</span>
          <span className="search">
            <Search size={18} aria-hidden="true" className="search__icon" />
            <input
              className="input"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              placeholder="12.8, ук 6.1, оружие, маска…"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setLimit(PAGE);
              }}
            />
            {text && (
              <button type="button" className="search__clear" aria-label="Очистить" onClick={() => setText('')}>
                <X size={18} />
              </button>
            )}
          </span>
        </label>
        <div className="chips lawbook__codes" role="group" aria-label="Свод">
          <button type="button" className="code-chip" aria-pressed={code === ''} onClick={() => pickCode('')}>
            Все
          </button>
          {docs.map((d) => (
            <button key={d.id} type="button" className="code-chip" aria-pressed={code === d.code} onClick={() => pickCode(d.code)}>
              {d.code}
            </button>
          ))}
        </div>
      </div>

      {usesBase && (
        <p className="law-note small">
          Для <b>{server}</b> свой свод ещё не загружен — показана редакция <b>{BASE_SERVER}</b>. Номера статей
          на вашем сервере могут отличаться: сверяйтесь с форумом.
        </p>
      )}

      {result && (
        <p className="small muted" role="status">
          {result.fixed && <>Искали «{result.fixed}». </>}
          Найдено: <b className="mono">{result.found.length}</b>
        </p>
      )}

      {browsing && !code && (
        <div className="codes-grid">
          {docs.length === 0 && <p className="empty panel">Законы ещё не загружены. Их добавляет админ.</p>}
          {docs.map((d) => (
            <button key={d.id} type="button" className="panel code-card" onClick={() => pickCode(d.code)}>
              <span className="code-card__code">{d.code}</span>
              <span className="code-card__name">{d.name}</span>
              <span className="small muted">
                {d.count} ст. · {d.server === server ? server : d.fallback ? `редакция ${d.server}` : 'все сервера'}
              </span>
            </button>
          ))}
        </div>
      )}

      {(code || result) && (
        <div className="laws">
          {shown.slice(0, limit).map((it, i) => {
            const prev = shown[i - 1];
            const head = browsing && it.chapter && (!prev || prev.chapter !== it.chapter);
            return (
              <Fragment key={it.key}>
                {head && <h2 className="law-chapter">{it.chapter}</h2>}
                <LawCard key={browsing ? 'b' : 's'} it={it} mark={mark} searching={!browsing} doc={docById.get(it.doc)} />
              </Fragment>
            );
          })}
          {shown.length === 0 && result && <p className="empty panel">Ничего не нашлось. Попробуйте номер статьи или другое слово.</p>}
          {shown.length > limit && (
            <button type="button" className="btn btn--outline btn--block" onClick={() => setLimit((l) => l + PAGE)}>
              Показать ещё ({shown.length - limit})
            </button>
          )}
        </div>
      )}

      <p className="small muted law-src">
        Тексты — с форума Majestic RP{docs.some((d) => d.server === BASE_SERVER) && <> (редакция {BASE_SERVER} — выгрузка проекта Golub4ikHelper, MIT)</>}.
        Официальная версия всегда на форуме:{' '}
        {docs.filter((d) => d.url).map((d, i) => (
          <Fragment key={d.id}>
            {i > 0 && ', '}
            <a href={d.url!} target="_blank" rel="noopener noreferrer" className="ulink">
              {d.code}
            </a>
          </Fragment>
        ))}
      </p>
    </div>
  );
}

function Hl({ text, mark }: { text: string; mark: RegExp | null }) {
  if (!mark) return <>{text}</>;
  const parts = text.split(mark);
  return <>{parts.map((p, i) => (i % 2 === 1 ? <mark key={i}>{p}</mark> : p))}</>;
}

function LawCard({ it, mark, searching, doc }: { it: Item; mark: RegExp | null; searching: boolean; doc?: LawDoc }) {
  const long = it.body.length > LONG;
  const [expanded, setExpanded] = useState(searching || !long);
  const [copied, setCopied] = useState(false);

  async function copy() {
    const head = `${it.code} ${/^\d/.test(it.num) && it.title ? 'ст. ' : ''}${it.num}${it.title ? ` — ${it.title}` : ''}`;
    try {
      await navigator.clipboard.writeText(it.body ? `${head}\n${it.body}` : head);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // без доступа к буферу просто ничего не делаем
    }
  }

  return (
    <article className="panel law">
      <header className="law__head">
        <span className="law__num">
          {it.code} <b>{it.num}</b>
        </span>
        <button type="button" className="icon-btn law__copy" onClick={copy} aria-label={copied ? 'Скопировано' : 'Скопировать статью'}>
          {copied ? <Check size={18} /> : <Copy size={18} />}
        </button>
      </header>
      {it.title && (
        <h3 className="law__title">
          <Hl text={it.title} mark={mark} />
        </h3>
      )}
      {it.body && (
        <div className={`law__body${expanded ? '' : ' law__body--cut'}`}>
          {it.body.split('\n').map((line, i) => {
            const pen = /^(наказание|санкция|меры наказания)\s*:/i.exec(line);
            if (pen) {
              return (
                <p key={i} className="law__pen">
                  <b>{pen[0]}</b>
                  <Hl text={line.slice(pen[0].length)} mark={mark} />
                </p>
              );
            }
            const part = /^(ч\.\s*\d+(?:\.\d+)?|\d+\))\s+/i.exec(line);
            return (
              <p key={i}>
                {part && <b className="law__part">{part[1]} </b>}
                <Hl text={part ? line.slice(part[0].length) : line} mark={mark} />
              </p>
            );
          })}
        </div>
      )}
      {(!expanded || searching) && (
        <footer className="law__foot small muted">
          {!expanded ? (
            <button type="button" className="ulink" onClick={() => setExpanded(true)}>
              <ChevronDown size={16} aria-hidden="true" /> Показать полностью
            </button>
          ) : (
            <span className="law__chapter">{it.chapter || doc?.name}</span>
          )}
          {searching && doc?.url && (
            <a href={doc.url} target="_blank" rel="noopener noreferrer" className="ulink" aria-label={`${doc.name} на форуме`}>
              <ExternalLink size={15} aria-hidden="true" />
            </a>
          )}
        </footer>
      )}
    </article>
  );
}
