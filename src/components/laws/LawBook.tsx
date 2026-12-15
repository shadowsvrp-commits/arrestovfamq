'use client';

import { ArrowLeft, Check, ChevronDown, Copy, ExternalLink, Flame, Link2, MessageCircle, Pin, PinOff, Search, Star, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { lawUsed, toggleLawFav, toggleLawPin } from '@/app/actions/laws';
import { fixLayout, highlightRe, isEmptyQuery, norm, numMatches, parseQuery } from '@/lib/law-search';
import { BASE_SERVER, LAW_SERVERS, LAWS_COOKIE, type LawArticle, type LawDoc } from '@/lib/laws-meta';

const PAGE = 40;
const LONG = 700;

type Item = LawArticle & { code: string; hay: string; key: string; ref: string };
type Key = { code: string; num: string };
type Quick = { favs: Key[]; pins: Key[]; popular: (Key & { n: number })[] };

const refOf = (code: string, num: string) => `${code}:${num}`;
const headOf = (code: string, num: string, title: string) => `${code} ${/^\d/.test(num) && title ? 'ст. ' : ''}${num}${title ? ` — ${title}` : ''}`;

type Props = {
  server: string;
  docs: LawDoc[];
  articles: LawArticle[];
  quick: Quick;
  canPin: boolean;
  /** Открыть сразу эту статью: /laws?a=УК:12.8 */
  open?: string;
};

export function LawBook({ server, docs, articles, quick, canPin, open }: Props) {
  const router = useRouter();
  const [text, setText] = useState('');
  const [code, setCode] = useState<string>('');
  const [limit, setLimit] = useState(PAGE);
  const [focus, setFocus] = useState<string | null>(null);
  const [favs, setFavs] = useState(() => quick.favs.map((k) => refOf(k.code, k.num)));
  const [pins, setPins] = useState(() => quick.pins.map((k) => refOf(k.code, k.num)));
  const [note, setNote] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const deferred = useDeferredValue(text);

  const docById = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs]);
  const items: Item[] = useMemo(
    () =>
      articles.map((a, i) => {
        const c = docById.get(a.doc)?.code ?? '';
        return { ...a, code: c, key: `${a.doc}-${i}`, ref: refOf(c, a.num), hay: norm(`${a.num} ${a.title} ${a.chapter} ${a.body}`) };
      }),
    [articles, docById],
  );
  const byRef = useMemo(() => {
    const m = new Map<string, Item>();
    for (const it of items) if (!m.has(it.ref)) m.set(it.ref, it);
    return m;
  }, [items]);
  const find = (ref: string) => {
    const hit = byRef.get(ref);
    if (hit) return hit;
    // «УК:12.8.» и «УК:12.8» — одна статья; регистр свода не важен
    const [c = '', n = ''] = ref.split(/:(.*)/s);
    const want = n.replace(/\.$/, '');
    return items.find((it) => it.code.toLowerCase() === c.toLowerCase() && it.num.replace(/\.$/, '') === want);
  };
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

  const focused = focus ? find(focus) : undefined;
  const browsing = !result;
  const shown = browsing ? (code ? items.filter((it) => it.code === code) : []) : result.found;
  const mark = result ? highlightRe(result.q.words) : null;
  const usesBase = docs.some((d) => d.fallback);
  const favSet = useMemo(() => new Set(favs), [favs]);
  const pinSet = useMemo(() => new Set(pins), [pins]);

  const lists = useMemo(() => {
    const pick = (refs: string[]) => refs.map((r) => find(r)).filter((x): x is Item => !!x);
    const pinned = pick(pins);
    const mine = pick(favs);
    const used = new Set([...pinned, ...mine].map((x) => x.ref));
    const hot = quick.popular
      .map((k) => ({ it: find(refOf(k.code, k.num)), n: k.n }))
      .filter((x): x is { it: Item; n: number } => !!x.it && !used.has(x.it.ref))
      .slice(0, 8);
    return { pinned, mine, hot };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pins, favs, quick.popular, byRef]);

  // Открыть статью по ссылке
  useEffect(() => {
    if (open) setFocus(open);
  }, [open]);

  // «/» — к поиску, как на форумах и в GitHub
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      searchRef.current?.focus();
      searchRef.current?.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function setUrl(ref: string | null) {
    const url = ref ? `/laws?a=${encodeURIComponent(ref)}` : '/laws';
    window.history.replaceState(null, '', url);
  }

  function openRef(ref: string) {
    setFocus(ref);
    setUrl(ref);
    const it = find(ref);
    if (it) void lawUsed(it.code, it.num);
    requestAnimationFrame(() => topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  function closeFocus() {
    setFocus(null);
    setUrl(null);
  }

  function flash(msg: string) {
    setNote(msg);
    setTimeout(() => setNote((n) => (n === msg ? '' : n)), 2600);
  }

  async function onFav(it: Item) {
    const had = favSet.has(it.ref);
    setFavs((f) => (had ? f.filter((x) => x !== it.ref) : [it.ref, ...f]));
    const res = await toggleLawFav(it.code, it.num);
    if (!res.ok) {
      setFavs((f) => (had ? [it.ref, ...f.filter((x) => x !== it.ref)] : f.filter((x) => x !== it.ref)));
      flash(res.error ?? 'Не получилось');
    }
  }

  async function onPin(it: Item) {
    const had = pinSet.has(it.ref);
    setPins((p) => (had ? p.filter((x) => x !== it.ref) : [...p, it.ref]));
    const res = await toggleLawPin(it.code, it.num);
    if (!res.ok) {
      setPins((p) => (had ? [...p.filter((x) => x !== it.ref), it.ref] : p.filter((x) => x !== it.ref)));
      flash(res.error ?? 'Не получилось');
    } else flash(res.pinned ? 'Закреплено для всей семьи' : 'Откреплено');
  }

  async function onShare(it: Item) {
    const url = `${window.location.origin}/laws?s=${encodeURIComponent(server)}&a=${encodeURIComponent(it.ref)}`;
    void lawUsed(it.code, it.num);
    try {
      await navigator.clipboard.writeText(url);
      flash('Ссылка на статью скопирована');
    } catch {
      window.prompt('Ссылка на статью', url);
    }
  }

  function onChat(it: Item) {
    void lawUsed(it.code, it.num);
    router.push(`/chat?say=${encodeURIComponent(`${it.code} ${it.num} `)}`);
  }

  const cardProps = (it: Item) => ({
    fav: favSet.has(it.ref),
    pinned: pinSet.has(it.ref),
    canPin,
    onFav: () => onFav(it),
    onPin: () => onPin(it),
    onShare: () => onShare(it),
    onChat: () => onChat(it),
    onCopied: () => void lawUsed(it.code, it.num),
  });

  function changeServer(next: string) {
    document.cookie = `${LAWS_COOKIE}=${encodeURIComponent(next)}; path=/; max-age=31536000; samesite=lax`;
    router.push(`/laws?s=${encodeURIComponent(next)}`);
  }

  function pickCode(next: string) {
    setCode(next);
    setLimit(PAGE);
    if (focus) closeFocus();
  }

  const chip = (it: Item, extra?: React.ReactNode) => (
    <button key={it.ref} type="button" className="quick__chip" onClick={() => openRef(it.ref)} title={headOf(it.code, it.num, it.title)}>
      <b>
        {it.code} {it.num}
      </b>
      {it.title && <span>{it.title}</span>}
      {extra}
    </button>
  );

  return (
    <div className="lawbook" ref={topRef}>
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
              ref={searchRef}
              className="input"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              aria-keyshortcuts="/"
              placeholder="12.8, ук 6.1, оружие, маска…"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setLimit(PAGE);
                if (focus) closeFocus();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && text) {
                  e.preventDefault();
                  setText('');
                }
              }}
            />
            {!text && (
              <kbd className="search__kbd" aria-hidden="true">
                /
              </kbd>
            )}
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

      {note && (
        <p className="law-toast" role="status">
          {note}
        </p>
      )}

      {focus && (
        <div className="law-focus">
          <button type="button" className="btn btn--ghost btn--sm law-focus__back" onClick={closeFocus}>
            <ArrowLeft size={16} /> {code ? `К своду ${code}` : result ? 'К поиску' : 'Ко всем сводам'}
          </button>
          {focused ? (
            <LawCard key={focused.ref} it={focused} mark={null} searching doc={docById.get(focused.doc)} {...cardProps(focused)} />
          ) : (
            <p className="empty panel">
              Статьи <b>{focus.replace(':', ' ')}</b> нет в своде {server}. Возможно, номер другой на вашем сервере — найдите её поиском.
            </p>
          )}
        </div>
      )}

      {!focus && browsing && !code && (lists.pinned.length > 0 || lists.mine.length > 0 || lists.hot.length > 0) && (
        <section className="panel panel--pad quick" aria-label="Быстрый доступ">
          {lists.pinned.length > 0 && (
            <div className="quick__group">
              <h2 className="quick__title">
                <Pin size={16} aria-hidden="true" /> Закреплено руководством
              </h2>
              <div className="quick__list">{lists.pinned.map((it) => chip(it))}</div>
            </div>
          )}
          {lists.mine.length > 0 && (
            <div className="quick__group">
              <h2 className="quick__title">
                <Star size={16} aria-hidden="true" /> Моё избранное
              </h2>
              <div className="quick__list">{lists.mine.map((it) => chip(it))}</div>
            </div>
          )}
          {lists.hot.length > 0 && (
            <div className="quick__group">
              <h2 className="quick__title">
                <Flame size={16} aria-hidden="true" /> Чаще всего в семье
              </h2>
              <div className="quick__list">{lists.hot.map(({ it }) => chip(it))}</div>
            </div>
          )}
        </section>
      )}
      {!focus && browsing && !code && lists.mine.length === 0 && (
        <p className="small muted quick__hint">
          <Star size={14} aria-hidden="true" /> Нажмите звёздочку у статьи — она появится здесь, наверху. Клавиша <kbd>/</kbd> — сразу к поиску.
        </p>
      )}

      {!focus && result && (
        <p className="small muted" role="status">
          {result.fixed && <>Искали «{result.fixed}». </>}
          Найдено: <b className="mono">{result.found.length}</b>
        </p>
      )}

      {!focus && browsing && !code && (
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

      {!focus && (code || result) && (
        <div className="laws">
          {shown.slice(0, limit).map((it, i) => {
            const prev = shown[i - 1];
            const head = browsing && it.chapter && (!prev || prev.chapter !== it.chapter);
            return (
              <Fragment key={it.key}>
                {head && <h2 className="law-chapter">{it.chapter}</h2>}
                <LawCard key={browsing ? 'b' : 's'} it={it} mark={mark} searching={!browsing} doc={docById.get(it.doc)} {...cardProps(it)} />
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

type CardActs = {
  fav: boolean;
  pinned: boolean;
  canPin: boolean;
  onFav: () => void;
  onPin: () => void;
  onShare: () => void;
  onChat: () => void;
  onCopied: () => void;
};

function LawCard({ it, mark, searching, doc, fav, pinned, canPin, onFav, onPin, onShare, onChat, onCopied }: { it: Item; mark: RegExp | null; searching: boolean; doc?: LawDoc } & CardActs) {
  const long = it.body.length > LONG;
  const [expanded, setExpanded] = useState(searching || !long);
  const [copied, setCopied] = useState(false);

  async function copy() {
    const head = headOf(it.code, it.num, it.title);
    try {
      await navigator.clipboard.writeText(it.body ? `${head}\n${it.body}` : head);
      setCopied(true);
      onCopied();
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // без доступа к буферу просто ничего не делаем
    }
  }

  return (
    <article className="panel law" data-pinned={pinned || undefined}>
      <header className="law__head">
        <span className="law__num">
          {pinned && <Pin size={14} aria-label="Закреплено" className="law__pin-mark" />}
          {it.code} <b>{it.num}</b>
        </span>
        <span className="law__acts" role="toolbar" aria-label={`Статья ${it.code} ${it.num}`}>
          <button type="button" className="icon-btn law__act" data-on={fav || undefined} onClick={onFav} aria-pressed={fav} aria-label={fav ? 'Убрать из избранного' : 'В избранное'} title={fav ? 'Убрать из избранного' : 'В избранное'}>
            <Star size={17} fill={fav ? 'currentColor' : 'none'} />
          </button>
          <button type="button" className="icon-btn law__act" onClick={onChat} aria-label="Отправить в чат" title="Отправить в чат">
            <MessageCircle size={17} />
          </button>
          <button type="button" className="icon-btn law__act" onClick={onShare} aria-label="Скопировать ссылку на статью" title="Ссылка на статью">
            <Link2 size={17} />
          </button>
          {canPin && (
            <button type="button" className="icon-btn law__act" data-on={pinned || undefined} onClick={onPin} aria-pressed={pinned} aria-label={pinned ? 'Открепить для семьи' : 'Закрепить для всей семьи'} title={pinned ? 'Открепить' : 'Закрепить для всей семьи'}>
              {pinned ? <PinOff size={17} /> : <Pin size={17} />}
            </button>
          )}
          <button type="button" className="icon-btn law__act" onClick={copy} aria-label={copied ? 'Скопировано' : 'Скопировать статью'} title="Скопировать текст">
            {copied ? <Check size={17} /> : <Copy size={17} />}
          </button>
        </span>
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
