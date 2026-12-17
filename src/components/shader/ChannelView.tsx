'use client';

import { ArrowDown, CornerUpLeft, Pencil, SendHorizontal, Trash2, X } from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from 'react';
import { shDelete, shEdit, shMarkRead, shOlder, shSend } from '@/app/actions/shader';
import { Avatar } from '@/components/Avatar';
import { chatParser, mentions } from '@/lib/chat';
import { has, MSG_MAX, P } from '@/lib/shader/perms';
import type { ShMessage } from '@/lib/shader/server';
import { BatMark } from './Bat';
import { ChannelHeader, memberHandlers, useServer } from './ServerApp';

type Mode = { kind: 'reply' | 'edit'; msg: ShMessage } | null;

const GROUP_MS = 7 * 60_000;
const EDIT_MS = 24 * 3600_000;
const timeFmt = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
const dayKey = (iso: string) => new Date(iso).toDateString();

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date(Date.now() - 86400_000);
  if (d.toDateString() === today.toDateString()) return 'Сегодня';
  if (d.toDateString() === y.toDateString()) return 'Вчера';
  return dayFmt.format(d);
}

export function ChannelView({ channelId, initial, hasOlder: olderAtStart }: { channelId: number; initial: ShMessage[]; hasOlder: boolean; syncedAt: number }) {
  const s = useServer();
  const channel = s.channels.find((c) => c.id === channelId)!;
  const canSend = has(channel.perms, P.SEND) && (!s.me.timeoutUntil || s.me.isOwner);
  const canManage = has(channel.perms, P.MANAGE_MESSAGES);
  const [messages, setMessages] = useState(initial.filter((m) => !m.deleted));
  const [draft, setDraft] = useState('');
  const [mode, setMode] = useState<Mode>(null);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const [hasOlder, setHasOlder] = useState(olderAtStart);
  const [below, setBelow] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  // «Упомянуть» из карточки участника: дописываем @ник в поле сообщения.
  useEffect(() => {
    const on = (e: Event) => {
      const nick = String((e as CustomEvent<string>).detail ?? '');
      if (!nick) return;
      setDraft((d) => `${d}${d && !/\s$/.test(d) ? ' ' : ''}@${nick} `);
      requestAnimationFrame(() => {
        const el = input.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      });
    };
    window.addEventListener('sh:mention', on);
    return () => window.removeEventListener('sh:mention', on);
  }, []);
  const stick = useRef(true);
  const prepend = useRef<number | null>(null);
  const readTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const parse = useMemo(() => chatParser([], s.members.map((m) => m.nick)), [s.members]);

  const lastId = () => messages.at(-1)?.id ?? 0;
  const scheduleRead = (id: number) => {
    clearTimeout(readTimer.current);
    readTimer.current = setTimeout(() => {
      if (document.visibilityState === 'visible' && id) void shMarkRead(channelId, id);
    }, 800);
  };

  useEffect(() => {
    s.markSeen(channelId);
    if (initial.length) scheduleRead(initial[initial.length - 1].id);
    const off = s.subscribe(channelId, {
      message: (m) => {
        setMessages((cur) => (cur.some((x) => x.id === m.id) ? cur : [...cur, m].sort((a, b) => a.id - b.id).slice(-400)));
        if (!stick.current && m.userId !== s.me.id) setBelow((n) => n + 1);
        if (stick.current) scheduleRead(m.id);
        s.markSeen(channelId);
      },
      update: (m) =>
        setMessages((cur) =>
          m.deleted
            ? cur.filter((x) => x.id !== m.id).map((x) => (x.replyTo?.id === m.id ? { ...x, replyTo: { ...x.replyTo, body: '' } } : x))
            : cur.map((x) => (x.id === m.id ? m : x.replyTo?.id === m.id ? { ...x, replyTo: { ...x.replyTo, body: m.body.slice(0, 140) } } : x)),
        ),
    });
    return () => {
      off();
      clearTimeout(readTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId]);

  // прокрутка: держимся низа, при подгрузке старых — сохраняем позицию
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    if (prepend.current !== null) {
      el.scrollTop = el.scrollHeight - prepend.current;
      prepend.current = null;
    } else if (stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const onScroll = () => {
    const el = list.current!;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stick.current = near;
    if (near && below) {
      setBelow(0);
      scheduleRead(lastId());
    }
  };

  const loadOlder = () =>
    start(async () => {
      const first = messages[0]?.id;
      if (!first) return;
      const older = await shOlder(channelId, first);
      prepend.current = list.current ? list.current.scrollHeight - list.current.scrollTop : null;
      setMessages((cur) => [...older.filter((m) => !m.deleted && !cur.some((x) => x.id === m.id)), ...cur]);
      if (older.length < 60) setHasOlder(false);
    });

  const submit = () => {
    const text = draft.trim();
    if (!text || pending) return;
    const m = mode;
    start(async () => {
      if (m?.kind === 'edit') {
        const r = await shEdit(m.msg.id, text);
        if (!r.ok) return setError(r.error);
        setMessages((cur) => cur.map((x) => (x.id === m.msg.id ? { ...x, body: text, edited: true } : x)));
      } else {
        const r = await shSend(channelId, text, m?.kind === 'reply' ? m.msg.id : null);
        if (!r.ok) return setError(r.error);
        stick.current = true;
        setMessages((cur) => (cur.some((x) => x.id === r.message.id) ? cur : [...cur, r.message]));
      }
      setError('');
      setDraft('');
      setMode(null);
      input.current?.focus();
    });
  };

  const remove = (msg: ShMessage) => {
    if (!confirm('Удалить сообщение?')) return;
    start(async () => {
      const r = await shDelete(msg.id);
      if (!r.ok) return setError(r.error);
      setMessages((cur) => cur.filter((x) => x.id !== msg.id));
    });
  };

  const startEdit = (msg: ShMessage) => {
    setMode({ kind: 'edit', msg });
    setDraft(msg.body);
    requestAnimationFrame(() => input.current?.focus());
  };

  const onKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    } else if (e.key === 'Escape' && mode) {
      setMode(null);
      if (mode.kind === 'edit') setDraft('');
    } else if (e.key === 'ArrowUp' && !draft) {
      const mine = [...messages].reverse().find((m) => m.userId === s.me.id && Date.now() - Date.parse(m.createdAt) < EDIT_MS);
      if (mine) {
        e.preventDefault();
        startEdit(mine);
      }
    }
  };

  const renderBody = (body: string) =>
    parse(body).map((p, i) =>
      p.t === 'link' ? (
        <a key={i} href={p.href} target="_blank" rel="noopener noreferrer nofollow">{p.v}</a>
      ) : p.t === 'mention' ? (
        <span key={i} className="sh-mention" data-me={p.nick.toLowerCase() === s.me.nick.toLowerCase() ? '' : undefined}>{p.v}</span>
      ) : (
        <Fragment key={i}>{p.v}</Fragment>
      ),
    );

  return (
    <div className="sh-chan">
      <ChannelHeader channel={channel} />
      <div className="sh-msgs" ref={list} onScroll={onScroll} aria-live="polite">
        {hasOlder ? (
          <button type="button" className="btn btn--ghost btn--sm sh-older" onClick={loadOlder} disabled={pending}>Показать раньше</button>
        ) : (
          <div className="sh-welcome">
            <span className="sh-welcome__icon">#</span>
            <h2>Добро пожаловать в #{channel.name}</h2>
            <p className="sh-muted">{channel.topic || 'Это начало канала.'}</p>
          </div>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt);
          const grouped = !newDay && prev && prev.userId === m.userId && !m.replyTo && Date.parse(m.createdAt) - Date.parse(prev.createdAt) < GROUP_MS;
          const mine = m.userId === s.me.id;
          const pinged = !mine && mentions(m.body, s.me.nick);
          return (
            <Fragment key={m.id}>
              {newDay && <div className="sh-day"><span>{dayLabel(m.createdAt)}</span></div>}
              <article className="sh-msg" data-grouped={grouped ? '' : undefined} data-ping={pinged ? '' : undefined} data-system={m.userId ? undefined : ''}>
                {m.replyTo && (
                  <div className="sh-msg__reply">
                    <CornerUpLeft size={13} aria-hidden="true" />
                    <b>{m.replyTo.nick}</b>
                    <span>{m.replyTo.body || 'Сообщение удалено'}</span>
                  </div>
                )}
                <div className="sh-msg__row">
                  <div className="sh-msg__side">
                    {grouped ? (
                      <time className="sh-msg__mini" dateTime={m.createdAt}>{timeFmt.format(new Date(m.createdAt))}</time>
                    ) : m.userId ? (
                      <button type="button" className="sh-msg__avabtn" aria-label={`Профиль: ${m.nick}`} {...memberHandlers(s.openMember, { userId: m.userId, nick: m.nick, avatar: m.avatar })}>
                        <Avatar nick={m.nick} src={m.avatar} size={40} />
                      </button>
                    ) : (
                      <span className="sh-msg__sys"><BatMark size={30} /></span>
                    )}
                  </div>
                  <div className="sh-msg__main">
                    {!grouped && (
                      <div className="sh-msg__head">
                        {m.userId ? (
                          <button type="button" className="sh-msg__nick" style={{ color: s.colorOf(m.userId) }} {...memberHandlers(s.openMember, { userId: m.userId, nick: m.nick, avatar: m.avatar })}>{m.nick}</button>
                        ) : (
                          <b className="sh-msg__nick">{m.nick}</b>
                        )}
                        {!m.userId && <span className="sh-tag">система</span>}
                        <time dateTime={m.createdAt}>{dayLabel(m.createdAt) === 'Сегодня' ? '' : `${dayLabel(m.createdAt)}, `}{timeFmt.format(new Date(m.createdAt))}</time>
                      </div>
                    )}
                    <div className="sh-msg__body">
                      {renderBody(m.body)}
                      {m.edited && <span className="sh-msg__edited"> (изменено)</span>}
                    </div>
                  </div>
                  {m.userId && (
                    <div className="sh-msg__tools">
                      {canSend && (
                        <button type="button" aria-label="Ответить" title="Ответить" onClick={() => { setMode({ kind: 'reply', msg: m }); input.current?.focus(); }}>
                          <CornerUpLeft size={16} />
                        </button>
                      )}
                      {mine && Date.now() - Date.parse(m.createdAt) < EDIT_MS && (
                        <button type="button" aria-label="Изменить" title="Изменить" onClick={() => startEdit(m)}><Pencil size={16} /></button>
                      )}
                      {(mine || canManage) && (
                        <button type="button" aria-label="Удалить" title="Удалить" className="sh-danger" onClick={() => remove(m)}><Trash2 size={16} /></button>
                      )}
                    </div>
                  )}
                </div>
              </article>
            </Fragment>
          );
        })}
      </div>
      {below > 0 && (
        <button type="button" className="sh-below" onClick={() => { const el = list.current!; el.scrollTop = el.scrollHeight; setBelow(0); }}>
          <ArrowDown size={16} /> Новые сообщения: {below}
        </button>
      )}
      <form className="sh-compose" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {mode && (
          <div className="sh-compose__mode">
            {mode.kind === 'reply' ? <>Ответ <b>{mode.msg.nick}</b></> : <>Изменение сообщения</>}
            <button type="button" className="icon-btn" aria-label="Отменить" onClick={() => { if (mode.kind === 'edit') setDraft(''); setMode(null); }}><X size={16} /></button>
          </div>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="sh-compose__box">
          <textarea
            ref={input}
            className="sh-compose__input"
            rows={1}
            value={draft}
            maxLength={MSG_MAX}
            disabled={!canSend}
            placeholder={canSend ? `Написать в #${channel.name}` : s.me.timeoutUntil && !s.me.isOwner ? 'У вас тайм-аут — писать пока нельзя' : 'Только чтение — здесь пишет администрация'}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKey}
            aria-label="Сообщение"
          />
          <button className="icon-btn sh-compose__send" disabled={!canSend || pending || !draft.trim()} aria-label="Отправить"><SendHorizontal size={20} /></button>
        </div>
      </form>
    </div>
  );
}
