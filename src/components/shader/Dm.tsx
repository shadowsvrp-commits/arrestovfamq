'use client';

import { ArrowLeft, MessageCircle, Pencil, Search, SendHorizontal, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from 'react';
import { dmDelete, dmEdit, dmSend } from '@/app/actions/dm';
import { Avatar } from '@/components/Avatar';
import { chatParser } from '@/lib/chat';
import type { DmMessage, DmPeer, DmThread } from '@/lib/shader/dm';

const POLL_MS = 2500;
const LIST_MS = 20_000;
const GROUP_MS = 7 * 60_000;
const EDIT_MS = 24 * 3600_000;
const timeFmt = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
const shortFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' });

function dayLabel(iso: string) {
  const d = new Date(iso);
  if (d.toDateString() === new Date().toDateString()) return 'Сегодня';
  if (d.toDateString() === new Date(Date.now() - 86400_000).toDateString()) return 'Вчера';
  return dayFmt.format(d);
}
const whenShort = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? timeFmt.format(d) : shortFmt.format(d);
};

/** Левая колонка: переписки и поиск людей, которым можно написать. */
export function DmShell({ threads, contacts, children }: { threads: DmThread[]; contacts: DmPeer[]; children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [q, setQ] = useState('');
  const open = decodeURIComponent(path.split('/')[3] ?? '').toLowerCase();

  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, LIST_MS);
    return () => clearInterval(t);
  }, [router]);

  const found = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? contacts.filter((c) => c.nick.toLowerCase().includes(s)).slice(0, 30) : [];
  }, [q, contacts]);

  return (
    <div className="dm" data-open={open ? '' : undefined}>
      <aside className="dm-side" aria-label="Личные сообщения">
        <header className="dm-side__head">
          <MessageCircle size={18} aria-hidden="true" />
          <h1>Личные сообщения</h1>
        </header>
        <label className="dm-search">
          <Search size={16} aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Найти человека…" aria-label="Кому написать" maxLength={24} />
        </label>
        {q.trim() ? (
          <ul className="dm-list">
            {found.map((c) => (
              <li key={c.id}>
                <Link href={`/shader/dm/${encodeURIComponent(c.nick)}`} className="dm-item" onClick={() => setQ('')}>
                  <Avatar nick={c.nick} src={c.avatar} size={36} />
                  <span className="dm-item__body"><b>{c.nick}</b><span className="sh-muted">Написать</span></span>
                </Link>
              </li>
            ))}
            {found.length === 0 && <li className="dm-empty sh-muted">Никого не нашли. Писать можно тем, с кем у вас общий сервер.</li>}
          </ul>
        ) : (
          <ul className="dm-list">
            {threads.map((t) => (
              <li key={t.id}>
                <Link href={`/shader/dm/${encodeURIComponent(t.peer.nick)}`} className="dm-item" aria-current={t.peer.nick.toLowerCase() === open ? 'page' : undefined}>
                  <Avatar nick={t.peer.nick} src={t.peer.avatar} size={36} />
                  <span className="dm-item__body">
                    <span className="dm-item__top"><b>{t.peer.nick}</b><time className="sh-muted">{whenShort(t.lastAt)}</time></span>
                    <span className="dm-item__last sh-muted">{t.lastFromMe ? 'Вы: ' : ''}{t.last}</span>
                  </span>
                  {t.unread > 0 && <span className="dm-badge" aria-label={`Непрочитанных: ${t.unread}`}>{t.unread > 99 ? '99+' : t.unread}</span>}
                </Link>
              </li>
            ))}
            {threads.length === 0 && <li className="dm-empty sh-muted">Переписок пока нет. Найдите человека в поиске выше или нажмите на участника сервера → «Написать».</li>}
          </ul>
        )}
      </aside>
      <section className="dm-main">{children}</section>
    </div>
  );
}

export function DmEmpty() {
  return (
    <div className="dm-blank">
      <MessageCircle size={40} aria-hidden="true" />
      <h2>Ваши личные сообщения</h2>
      <p className="sh-muted">Выберите переписку слева или найдите человека, чтобы написать ему.</p>
    </div>
  );
}

const parse = chatParser([], []);

/** Переписка с одним человеком: сообщения обновляются сами, пока окно открыто. */
export function DmChat({ me, peer, initial, initialRead }: { me: DmPeer; peer: DmPeer; initial: DmMessage[]; initialRead: number }) {
  const router = useRouter();
  const [msgs, setMsgs] = useState(initial);
  const [read, setRead] = useState(initialRead);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<DmMessage | null>(null);
  const [error, setError] = useState('');
  const [pending, start] = useTransition();
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const atBottom = useRef(true);
  const since = useRef(Date.now());
  const lastId = useMemo(() => msgs.reduce((m, x) => Math.max(m, x.id), 0), [msgs]);
  const lastRef = useRef(lastId);
  lastRef.current = lastId;

  const merge = (incoming: DmMessage[]) =>
    setMsgs((cur) => {
      if (!incoming.length) return cur;
      const byId = new Map(cur.map((m) => [m.id, m]));
      for (const m of incoming) byId.set(m.id, m);
      // В памяти держим последние 400 сообщений: длинная переписка не раздувает приложение.
      return [...byId.values()].sort((a, b) => a.id - b.id).slice(-400);
    });

  useEffect(() => {
    let stop = false;
    let first = true;
    const tick = async () => {
      if (stop || document.visibilityState !== 'visible') return;
      try {
        const seen = document.hasFocus() ? '1' : '0';
        const r = await fetch(`/api/shader/dm?with=${peer.id}&after=${lastRef.current}&since=${since.current}&seen=${seen}`, { cache: 'no-store' });
        if (!r.ok) return;
        const j = (await r.json()) as { messages: DmMessage[]; read: number };
        since.current = Date.now();
        merge(j.messages);
        setRead(j.read);
        if (first || j.messages.some((m) => m.userId !== me.id)) router.refresh();
        first = false;
      } catch {
        // нет сети — спросим в следующий раз
      }
    };
    void tick();
    const t = setInterval(tick, POLL_MS);
    const onVis = () => void tick();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop = true;
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [peer.id, me.id, router]);

  useLayoutEffect(() => {
    const el = list.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [msgs]);

  const onScroll = () => {
    const el = list.current;
    if (el) atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const send = () => {
    const body = text.trim();
    if (!body || pending) return;
    setError('');
    start(async () => {
      if (editing) {
        const ok = await dmEdit(editing.id, body);
        if (ok) merge([{ ...editing, body, edited: true }]);
        else setError('Не получилось изменить');
        setEditing(null);
        setText('');
        return;
      }
      const r = await dmSend(peer.id, body);
      if (!r.ok) return setError(r.error);
      atBottom.current = true;
      merge([r.message]);
      setText('');
      router.refresh();
    });
  };

  const remove = (m: DmMessage) =>
    start(async () => {
      if (await dmDelete(m.id)) merge([{ ...m, deleted: true, body: '' }]);
    });

  const lastMine = [...msgs].reverse().find((m) => m.userId === me.id && !m.deleted);

  return (
    <div className="dm-chat">
      <header className="dm-chat__head">
        <Link href="/shader/dm" className="icon-btn dm-back" aria-label="К списку переписок"><ArrowLeft size={18} /></Link>
        <Avatar nick={peer.nick} src={peer.avatar} size={32} />
        <Link href={`/u/${encodeURIComponent(peer.nick)}`} className="dm-chat__nick">{peer.nick}</Link>
      </header>
      <div className="dm-msgs" ref={list} onScroll={onScroll} aria-live="polite">
        <div className="dm-hello">
          <Avatar nick={peer.nick} src={peer.avatar} size={72} />
          <h2>{peer.nick}</h2>
          <p className="sh-muted">Начало вашей переписки с {peer.nick}. Её видите только вы двое.</p>
        </div>
        {msgs.map((m, i) => {
          const prev = msgs[i - 1];
          const newDay = !prev || new Date(prev.at).toDateString() !== new Date(m.at).toDateString();
          const grouped = !newDay && prev && prev.userId === m.userId && Date.parse(m.at) - Date.parse(prev.at) < GROUP_MS;
          const who = m.userId === me.id ? me : peer;
          const mine = m.userId === me.id;
          return (
            <Fragment key={m.id}>
              {newDay && <div className="sh-day"><span>{dayLabel(m.at)}</span></div>}
              <div className="sh-msg" data-grouped={grouped ? '' : undefined}>
                <div className="sh-msg__row">
                  <div className="sh-msg__side">
                    {grouped ? (
                      <time className="sh-msg__mini" dateTime={m.at}>{timeFmt.format(new Date(m.at))}</time>
                    ) : (
                      <Avatar nick={who.nick} src={who.avatar} size={40} />
                    )}
                  </div>
                  <div className="sh-msg__main">
                    {!grouped && (
                      <div className="sh-msg__head">
                        <b className="sh-msg__nick">{who.nick}</b>
                        <time className="sh-msg__date" dateTime={m.at}>{dayLabel(m.at)}, {timeFmt.format(new Date(m.at))}</time>
                      </div>
                    )}
                    <div className="sh-msg__body" data-deleted={m.deleted ? '' : undefined}>
                      {m.deleted ? 'Сообщение удалено' : parse(m.body).map((p, k) =>
                        p.t === 'link' ? <a key={k} href={p.href} target="_blank" rel="noopener noreferrer nofollow">{p.v}</a> : <Fragment key={k}>{p.v}</Fragment>,
                      )}
                      {m.edited && !m.deleted && <span className="sh-msg__edited"> (изм.)</span>}
                    </div>
                    {mine && lastMine?.id === m.id && read >= m.id && <span className="dm-read">Прочитано</span>}
                  </div>
                </div>
                {mine && !m.deleted && (
                  <div className="sh-msg__tools">
                    {Date.now() - Date.parse(m.at) < EDIT_MS && (
                      <button type="button" title="Изменить" aria-label="Изменить" onClick={() => { setEditing(m); setText(m.body); box.current?.focus(); }}>
                        <Pencil size={16} />
                      </button>
                    )}
                    <button type="button" className="sh-danger" title="Удалить" aria-label="Удалить" onClick={() => remove(m)}><Trash2 size={16} /></button>
                  </div>
                )}
              </div>
            </Fragment>
          );
        })}
      </div>
      <form className="sh-compose dm-composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
        {editing && (
          <div className="sh-compose__mode">
            <span>Изменение сообщения</span>
            <button type="button" className="icon-btn" aria-label="Отменить" onClick={() => { setEditing(null); setText(''); }}><X size={15} /></button>
          </div>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="sh-compose__box">
          <textarea
            ref={box}
            className="sh-compose__input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
              if (e.key === 'Escape' && editing) { setEditing(null); setText(''); }
            }}
            placeholder={`Написать ${peer.nick}`}
            rows={1}
            maxLength={2000}
            aria-label={`Сообщение для ${peer.nick}`}
          />
          <button type="submit" className="icon-btn sh-compose__send" disabled={pending || !text.trim()} aria-label="Отправить"><SendHorizontal size={18} /></button>
        </div>
      </form>
    </div>
  );
}
