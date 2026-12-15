'use client';

import { ArrowDown, Bell, BellOff, Check, ChevronUp, Copy, CornerUpLeft, MessagesSquare, Pencil, SendHorizontal, Trash2, X } from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from 'react';
import { deleteMessage, editMessage, loadOlder, markRead, sendMessage } from '@/app/actions/chat';
import { Avatar } from '@/components/Avatar';
import { RolePill } from '@/components/RolePill';
import { CHAT_MAX, chatParser, mentions, type ChatPart } from '@/lib/chat';
import type { ChatMessage } from '@/lib/types';
import { LawDialog } from './LawDialog';

type Props = {
  meId: number;
  meNick: string;
  canModerate: boolean;
  initial: ChatMessage[];
  nicks: string[];
  codes: string[];
  syncedAt: number;
  hasOlder: boolean;
  initialDraft?: string;
};

type Mode = { kind: 'reply' | 'edit'; msg: ChatMessage } | null;
type Suggest = { list: string[]; index: number; start: number; end: number } | null;

const KEEP = 1000;
const EDIT_MS = 24 * 3600_000;
const NOTIFY_KEY = 'arrestov:chat-notify';
const dayFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });

function dayLabel(day: string, today: string, yesterday: string) {
  if (day === today) return 'Сегодня';
  if (day === yesterday) return 'Вчера';
  return dayFmt.format(new Date(`${day}T00:00:00Z`));
}
const mskDay = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 10);

export function ChatRoom({ meId, meNick, canModerate, initial, nicks, codes, syncedAt, hasOlder: olderAtStart, initialDraft = '' }: Props) {
  const [messages, setMessages] = useState(initial);
  const [draft, setDraft] = useState(initialDraft);
  const [mode, setMode] = useState<Mode>(null);
  const [error, setError] = useState('');
  const [live, setLive] = useState(false);
  const [pending, start] = useTransition();
  const [hasOlder, setHasOlder] = useState(olderAtStart);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [below, setBelow] = useState(0);
  const [openActions, setOpenActions] = useState<number | null>(null);
  const [suggest, setSuggest] = useState<Suggest>(null);
  const [law, setLaw] = useState<{ code: string; num: string } | null>(null);
  const [notify, setNotify] = useState<'off' | 'on' | 'blocked' | 'unsupported'>('off');
  const [flash, setFlash] = useState<number | null>(null);
  const [wide, setWide] = useState(true);

  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);
  const lastId = useRef(initial.at(-1)?.id ?? 0);
  const prepend = useRef<number | null>(null);
  const readTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const notifyRef = useRef(notify);
  notifyRef.current = notify;
  const unseen = useRef(0);

  const parse = useMemo(() => chatParser(codes, nicks), [codes, nicks]);
  const coarse = useRef(false);

  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const isPing = (m: ChatMessage) => m.userId !== meId && !m.deleted && (mentions(m.body, meNick) || messagesRef.current.find((x) => x.id === m.replyTo?.id)?.userId === meId);

  // ── Прочитано ──
  const scheduleRead = () => {
    clearTimeout(readTimer.current);
    readTimer.current = setTimeout(() => {
      if (document.visibilityState === 'visible' && stick.current && lastId.current) void markRead(lastId.current);
    }, 1200);
  };

  const add = (incoming: ChatMessage[], fromStream = false) => {
    const prev = messagesRef.current;
    const seen = new Set(prev.map((m) => m.id));
    const fresh = incoming.filter((m) => !seen.has(m.id));
    if (fresh.length === 0) return;
    lastId.current = Math.max(lastId.current, ...fresh.map((m) => m.id));
    if (fromStream) {
      const others = fresh.filter((m) => m.userId !== meId);
      if (!stick.current && others.length) setBelow((n) => n + others.length);
      if (document.visibilityState !== 'visible' && others.length) {
        unseen.current += others.length;
        document.title = `(${unseen.current}) Чат · Arrestov famq`;
      }
      for (const m of others) {
        const ping = mentions(m.body, meNick) || prev.find((x) => x.id === m.replyTo?.id)?.userId === meId;
        if (ping && notifyRef.current === 'on' && document.visibilityState !== 'visible') {
          try {
            new Notification(`${m.nick} в чате семьи`, { body: m.body.slice(0, 140), tag: `arrestov-chat-${m.id}`, icon: '/brand/logo-192.webp' });
          } catch {}
        }
      }
    }
    setMessages((cur) => {
      const ids = new Set(cur.map((m) => m.id));
      const add2 = fresh.filter((m) => !ids.has(m.id));
      return add2.length ? [...cur, ...add2].sort((a, b) => a.id - b.id).slice(-KEEP) : cur;
    });
    scheduleRead();
  };

  const replace = (m: ChatMessage) => setMessages((prev) => prev.map((x) => (x.id === m.id ? m : x.replyTo?.id === m.id ? { ...x, replyTo: { ...x.replyTo, body: m.deleted ? '' : m.body.slice(0, 140) } } : x)));

  // ── Поток ──
  useEffect(() => {
    coarse.current = window.matchMedia('(pointer: coarse)').matches;
    setWide(window.innerWidth >= 640);
    if (!('Notification' in window)) setNotify('unsupported');
    else if (Notification.permission === 'denied') setNotify('blocked');
    else if (Notification.permission === 'granted' && localStorage.getItem(NOTIFY_KEY) === 'on') setNotify('on');

    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const connect = () => {
      es = new EventSource(`/api/chat/stream?after=${lastId.current}&since=${syncedAt}`);
      es.onopen = () => setLive(true);
      es.addEventListener('message', (e) => add([JSON.parse((e as MessageEvent).data) as ChatMessage], true));
      es.addEventListener('update', (e) => replace(JSON.parse((e as MessageEvent).data) as ChatMessage));
      es.addEventListener('logout', () => {
        es?.close();
        window.location.href = '/login?next=/chat';
      });
      es.onerror = () => {
        setLive(false);
        if (es?.readyState === EventSource.CLOSED && !stopped) retry = setTimeout(connect, 4000);
      };
    };
    connect();
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        unseen.current = 0;
        document.title = 'Чат · Arrestov famq';
        scheduleRead();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    scheduleRead();
    if (initialDraft) {
      const el = input.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    }
    return () => {
      stopped = true;
      clearTimeout(retry);
      clearTimeout(readTimer.current);
      es?.close();
      document.removeEventListener('visibilitychange', onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Прокрутка ──
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    if (prepend.current !== null) {
      el.scrollTop += el.scrollHeight - prepend.current;
      prepend.current = null;
    } else if (stick.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  const onScroll = () => {
    const el = list.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (atBottom && !stick.current) {
      setBelow(0);
      scheduleRead();
    }
    stick.current = atBottom;
  };

  const toBottom = () => {
    const el = list.current;
    if (!el) return;
    stick.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    setBelow(0);
    scheduleRead();
  };

  async function older() {
    const first = messages[0];
    if (!first || loadingOlder) return;
    setLoadingOlder(true);
    const more = await loadOlder(first.id);
    setLoadingOlder(false);
    if (more.length < 60) setHasOlder(false);
    if (!more.length) return;
    prepend.current = list.current?.scrollHeight ?? null;
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      return [...more.filter((m) => !seen.has(m.id)), ...prev];
    });
  }

  function jumpTo(id: number) {
    const el = list.current?.querySelector<HTMLElement>(`[data-id="${id}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFlash(id);
    setTimeout(() => setFlash(null), 1600);
  }

  // ── Ввод ──
  const grow = () => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  };
  useLayoutEffect(grow, [draft, wide]);

  function updateSuggest(text: string, caret: number) {
    const m = /(^|[^A-Za-z0-9_.@])@([A-Za-z0-9_]{0,24})$/.exec(text.slice(0, caret));
    if (!m) return setSuggest(null);
    const q = m[2].toLowerCase();
    const starts = nicks.filter((n) => n.toLowerCase().startsWith(q));
    const has = q ? nicks.filter((n) => !n.toLowerCase().startsWith(q) && n.toLowerCase().includes(q)) : [];
    const found = [...starts, ...has].filter((n) => n !== meNick).slice(0, 6);
    if (!found.length) return setSuggest(null);
    setSuggest({ list: found, index: 0, start: caret - m[2].length - 1, end: caret });
  }

  function pickNick(nick: string) {
    if (!suggest) return;
    const next = `${draft.slice(0, suggest.start)}@${nick} ${draft.slice(suggest.end)}`;
    const caret = suggest.start + nick.length + 2;
    setDraft(next);
    setSuggest(null);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(caret, caret);
    });
  }

  function startReply(m: ChatMessage) {
    setMode({ kind: 'reply', msg: m });
    setOpenActions(null);
    input.current?.focus();
  }
  function startEdit(m: ChatMessage) {
    setMode({ kind: 'edit', msg: m });
    setDraft(m.body);
    setOpenActions(null);
    requestAnimationFrame(() => {
      const el = input.current;
      el?.focus();
      el?.setSelectionRange(el.value.length, el.value.length);
    });
  }
  function cancelMode() {
    if (mode?.kind === 'edit') setDraft('');
    setMode(null);
  }

  function remove(m: ChatMessage) {
    setOpenActions(null);
    if (!window.confirm(m.userId === meId ? 'Удалить сообщение?' : `Удалить сообщение ${m.nick}?`)) return;
    start(async () => {
      const res = await deleteMessage(m.id);
      if (!res.ok) setError(res.error);
      else replace({ ...m, body: '', deleted: true });
    });
  }

  async function copyText(m: ChatMessage) {
    setOpenActions(null);
    try {
      await navigator.clipboard.writeText(m.body);
    } catch {}
  }

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || pending) return;
    if (text.length > CHAT_MAX) return setError(`Максимум ${CHAT_MAX} символов`);
    const m = mode;
    start(async () => {
      if (m?.kind === 'edit') {
        const res = await editMessage(m.msg.id, text);
        if (!res.ok) return setError(res.error);
        replace({ ...m.msg, body: text, edited: true });
      } else {
        const reply = m?.kind === 'reply' ? m.msg.id : null;
        let res = await sendMessage(text, reply);
        // Сервер просит секунду между сообщениями — подождём сами, а не заставим нажимать ещё раз
        if (!res.ok && res.error === 'Не так быстро') {
          await new Promise((r) => setTimeout(r, 1100));
          res = await sendMessage(text, reply);
        }
        if (!res.ok) return setError(res.error);
        stick.current = true;
        add([res.message]);
      }
      setDraft('');
      setMode(null);
      setError('');
      setSuggest(null);
    });
  };

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (suggest) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const d = e.key === 'ArrowDown' ? 1 : -1;
        setSuggest({ ...suggest, index: (suggest.index + d + suggest.list.length) % suggest.list.length });
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        pickNick(suggest.list[suggest.index]!);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSuggest(null);
        return;
      }
    }
    if (e.key === 'Escape' && mode) {
      e.preventDefault();
      cancelMode();
      return;
    }
    if (e.key === 'ArrowUp' && !draft && !mode) {
      const mine = [...messages].reverse().find((m) => m.userId === meId && !m.deleted);
      if (mine && Date.now() - mine.at < EDIT_MS) {
        e.preventDefault();
        startEdit(mine);
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !coarse.current) {
      e.preventDefault();
      submit();
    }
  }

  async function toggleNotify() {
    if (notify === 'on') {
      localStorage.setItem(NOTIFY_KEY, 'off');
      return setNotify('off');
    }
    const p = await Notification.requestPermission();
    if (p === 'granted') {
      localStorage.setItem(NOTIFY_KEY, 'on');
      setNotify('on');
    } else if (p === 'denied') setNotify('blocked');
  }

  // ── Отрисовка ──
  const now = Date.now();
  const today = mskDay(now);
  const yesterday = mskDay(now - 86_400_000);

  const renderParts = (parts: ChatPart[]) =>
    parts.map((p, i) => {
      if (p.t === 'text') return <Fragment key={i}>{p.v}</Fragment>;
      if (p.t === 'link')
        return (
          <a key={i} href={p.href} target="_blank" rel="noopener noreferrer nofollow ugc" className="msg-link">
            {p.v.length > 60 ? `${p.v.slice(0, 57)}…` : p.v}
          </a>
        );
      if (p.t === 'mention')
        return (
          <span key={i} className="mention" data-me={p.nick === meNick || undefined}>
            {p.v}
          </span>
        );
      return (
        <button key={i} type="button" className="law-ref" onClick={() => setLaw({ code: p.code, num: p.num })} title={`Открыть ${p.code} ${p.num}`}>
          {p.v}
        </button>
      );
    });

  return (
    <section className="panel chat" aria-label="Общий чат">
      <div className="chat__head">
        <span className="chat__status" aria-live="polite">
          <span className="chat__dot" data-live={live} aria-hidden="true" />
          {live ? 'В эфире' : 'Подключаемся…'}
        </span>
        {notify !== 'unsupported' && (
          <button
            type="button"
            className="chat__bell"
            onClick={toggleNotify}
            disabled={notify === 'blocked'}
            aria-pressed={notify === 'on'}
            title={notify === 'blocked' ? 'Уведомления запрещены в настройках браузера' : 'Уведомлять, когда меня упоминают или мне отвечают'}
          >
            {notify === 'on' ? <Bell size={16} /> : <BellOff size={16} />}
            <span>{notify === 'on' ? 'Уведомления вкл.' : 'Уведомления'}</span>
          </button>
        )}
      </div>

      <div className="chat__list" ref={list} onScroll={onScroll} role="log" aria-live="polite" aria-relevant="additions">
        {hasOlder && messages.length > 0 && (
          <button type="button" className="chat__older" onClick={older} disabled={loadingOlder}>
            <ChevronUp size={16} /> {loadingOlder ? 'Загружаю…' : 'Показать раньше'}
          </button>
        )}
        {messages.length === 0 && (
          <div className="empty" style={{ margin: 'auto' }}>
            <MessagesSquare size={32} aria-hidden="true" />
            <p style={{ fontWeight: 800 }}>Тут пока тихо. Напишите первым.</p>
          </div>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || prev.day !== m.day;
          const mine = m.userId === meId;
          const cont = !newDay && !!prev && prev.userId === m.userId && !prev.deleted && !m.replyTo;
          const ping = isPing(m);
          const canEdit = mine && !m.deleted && now - m.at < EDIT_MS;
          const canDelete = !m.deleted && (mine || canModerate);
          const open = openActions === m.id;
          return (
            <Fragment key={m.id}>
              {newDay && (
                <div className="chat__day" role="separator">
                  <span>{dayLabel(m.day, today, yesterday)}</span>
                </div>
              )}
              <div className="msg" data-id={m.id} data-mine={mine} data-cont={cont} data-ping={ping || undefined} data-flash={flash === m.id || undefined} data-open={open || undefined}>
                <Avatar nick={m.nick} role={m.role} src={m.avatar} frame={m.frame} />
                <div className="bubble" onClick={(e) => coarse.current && !(e.target as HTMLElement).closest('a,button') && setOpenActions(open ? null : m.id)}>
                  {!mine && !cont && (
                    <p className="bubble__who" data-role={m.role ?? undefined}>
                      <span style={{ color: 'var(--rc, var(--text))' }}>{m.nick}</span>
                      {m.role && <RolePill role={m.role} />}
                    </p>
                  )}
                  {m.replyTo && (
                    <button type="button" className="bubble__quote" onClick={() => jumpTo(m.replyTo!.id)}>
                      <b>{m.replyTo.nick}</b>
                      <span>{m.replyTo.body || 'Сообщение удалено'}</span>
                    </button>
                  )}
                  <p className="bubble__text" data-deleted={m.deleted || undefined}>
                    {m.deleted ? 'Сообщение удалено' : renderParts(parse(m.body))}
                    <span className="bubble__time">
                      {m.edited && !m.deleted && <span className="bubble__edited">изм. </span>}
                      {m.time}
                    </span>
                  </p>
                </div>
                {!m.deleted && (
                  <div className="msg__tools" role="toolbar" aria-label="Действия с сообщением">
                    <button type="button" onClick={() => startReply(m)} aria-label="Ответить" title="Ответить">
                      <CornerUpLeft size={16} />
                    </button>
                    <button type="button" onClick={() => copyText(m)} aria-label="Копировать текст" title="Копировать">
                      <Copy size={16} />
                    </button>
                    {canEdit && (
                      <button type="button" onClick={() => startEdit(m)} aria-label="Изменить" title="Изменить">
                        <Pencil size={16} />
                      </button>
                    )}
                    {canDelete && (
                      <button type="button" onClick={() => remove(m)} aria-label="Удалить" title="Удалить" className="msg__del">
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </Fragment>
          );
        })}
      </div>

      {below > 0 && (
        <button type="button" className="chat__below" onClick={toBottom}>
          <ArrowDown size={16} /> Новые: {below}
        </button>
      )}

      {error && (
        <p className="form-error" role="alert" style={{ padding: '6px 14px 0' }}>
          {error}
        </p>
      )}

      {mode && (
        <div className="chat__mode">
          {mode.kind === 'reply' ? <CornerUpLeft size={16} aria-hidden="true" /> : <Pencil size={16} aria-hidden="true" />}
          <div className="chat__mode-text">
            <b>{mode.kind === 'reply' ? `Ответ ${mode.msg.nick}` : 'Редактирование'}</b>
            <span>{mode.msg.body}</span>
          </div>
          <button type="button" className="chat__mode-x" onClick={cancelMode} aria-label={mode.kind === 'reply' ? 'Не отвечать' : 'Отменить правку'}>
            <X size={16} />
          </button>
        </div>
      )}

      <form className="chat__form" onSubmit={submit}>
        {suggest && (
          <ul className="chat__suggest" role="listbox" aria-label="Участники">
            {suggest.list.map((n, i) => (
              <li key={n} role="option" aria-selected={i === suggest.index}>
                <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pickNick(n)}>
                  @{n}
                </button>
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={input}
          className="input chat__input"
          aria-label="Сообщение"
          placeholder={wide ? 'Сообщение · @ник — упомянуть · «УК 12.8» — ссылка на статью' : 'Сообщение · @ник · УК 12.8'}
          rows={1}
          value={draft}
          maxLength={CHAT_MAX}
          autoComplete="off"
          onChange={(e) => {
            setDraft(e.target.value);
            updateSuggest(e.target.value, e.target.selectionStart ?? e.target.value.length);
          }}
          onKeyDown={onKeyDown}
          onBlur={() => setTimeout(() => setSuggest(null), 150)}
        />
        <button type="submit" className="btn btn--accent chat__send" aria-label={mode?.kind === 'edit' ? 'Сохранить' : 'Отправить'} disabled={pending || !draft.trim()}>
          {mode?.kind === 'edit' ? <Check size={20} /> : <SendHorizontal size={20} />}
        </button>
      </form>
      {draft.length > CHAT_MAX - 150 && (
        <p className="small muted chat__count" aria-live="polite">
          {draft.length} / {CHAT_MAX}
        </p>
      )}

      {law && <LawDialog code={law.code} num={law.num} onClose={() => setLaw(null)} />}
    </section>
  );
}
