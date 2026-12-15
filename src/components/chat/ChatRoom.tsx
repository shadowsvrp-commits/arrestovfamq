'use client';

import { MessagesSquare, SendHorizontal } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react';
import { sendMessage } from '@/app/actions/chat';
import { Avatar } from '@/components/Avatar';
import { RolePill } from '@/components/RolePill';
import type { ChatMessage } from '@/lib/types';

const MAX = 500;

export function ChatRoom({ meId, initial }: { meId: number; initial: ChatMessage[] }) {
  const [messages, setMessages] = useState(initial);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [live, setLive] = useState(false);
  const [pending, start] = useTransition();
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const lastId = useRef(initial.at(-1)?.id ?? 0);

  const add = (incoming: ChatMessage[]) =>
    setMessages((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const fresh = incoming.filter((m) => !seen.has(m.id));
      if (fresh.length === 0) return prev;
      lastId.current = Math.max(lastId.current, ...fresh.map((m) => m.id));
      return [...prev, ...fresh].sort((a, b) => a.id - b.id).slice(-300);
    });

  // Поток новых сообщений с сервера (Server-Sent Events). Браузер сам переподключается.
  useEffect(() => {
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const connect = () => {
      es = new EventSource(`/api/chat/stream?after=${lastId.current}`);
      es.onopen = () => setLive(true);
      es.addEventListener('message', (e) => add([JSON.parse((e as MessageEvent).data) as ChatMessage]));
      es.addEventListener('logout', () => {
        es?.close();
        window.location.href = '/login?next=/chat';
      });
      es.onerror = () => {
        setLive(false);
        if (es?.readyState === EventSource.CLOSED && !stopped) {
          retry = setTimeout(connect, 4000);
        }
      };
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      es?.close();
    };
  }, []);

  // Держим прокрутку внизу, если пользователь не листает историю.
  useLayoutEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const onScroll = () => {
    const el = list.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || pending) return;
    start(async () => {
      const res = await sendMessage(text);
      if (res.ok) {
        setDraft('');
        setError('');
        stick.current = true;
        add([res.message]);
      } else {
        setError(res.error);
      }
    });
  };

  return (
    <section className="panel chat" aria-label="Общий чат">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', borderBottom: '1px solid var(--line)' }}>
        <span className="chat__status" aria-live="polite">
          <span className="chat__dot" data-live={live} aria-hidden="true" />
          {live ? 'В эфире' : 'Подключаемся…'}
        </span>
        <span className="small muted" style={{ fontWeight: 700 }}>Сообщений: {messages.length}</span>
      </div>
      <div className="chat__list" ref={list} onScroll={onScroll} role="log" aria-live="polite" aria-relevant="additions">
        {messages.length === 0 && (
          <div className="empty" style={{ margin: 'auto' }}>
            <MessagesSquare size={32} aria-hidden="true" />
            <p style={{ fontWeight: 800 }}>Тут пока тихо. Напишите первым.</p>
          </div>
        )}
        {messages.map((m, i) => {
          const mine = m.userId === meId;
          const cont = i > 0 && messages[i - 1]!.userId === m.userId;
          return (
            <div key={m.id} className="msg" data-mine={mine} data-cont={cont}>
              <Avatar nick={m.nick} role={m.role} src={m.avatar} frame={m.frame} />
              <div className="bubble">
                {!mine && !cont && (
                  <p className="bubble__who" data-role={m.role ?? undefined}>
                    <span style={{ color: 'var(--rc, var(--text))' }}>{m.nick}</span>
                    {m.role && <RolePill role={m.role} />}
                  </p>
                )}
                <p className="bubble__text">
                  {m.body}
                  <span className="bubble__time">{m.time}</span>
                </p>
              </div>
            </div>
          );
        })}
      </div>
      {error && <p className="form-error" role="alert" style={{ padding: '6px 14px 0' }}>{error}</p>}
      <form className="chat__form" onSubmit={submit}>
        <input
          className="input"
          aria-label="Сообщение"
          placeholder="Сообщение"
          value={draft}
          maxLength={MAX}
          autoComplete="off"
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" className="btn btn--accent" aria-label="Отправить" disabled={pending || !draft.trim()} style={{ padding: '0 16px' }}>
          <SendHorizontal size={20} />
        </button>
      </form>
    </section>
  );
}
