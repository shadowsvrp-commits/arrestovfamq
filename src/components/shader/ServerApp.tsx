'use client';

import { ChevronDown, ChevronRight, Crown, Hash, HeadphoneOff, Headphones, Lock, Menu, MessageCircle, Mic, MicOff, PhoneOff, Settings, Timer, UserCheck, Users, Volume2, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSelectedLayoutSegment } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { channelPerms, basePerms, has, P, type Overwrite } from '@/lib/shader/perms';
import type { ShChannel, ShMember, ShMessage, ShRole } from '@/lib/shader/server';
import { BatMark } from './Bat';
import { MemberPop, type Anchor, type PopState } from './MemberPop';
import { useVoice, type Signal, type VoiceState } from './useVoice';

export type VoiceEntry = { channelId: number; userId: number; nick: string; avatar: string | null; muted: boolean };
type Me = { id: number; nick: string; avatar: string | null; base: number; top: number; isOwner: boolean; timeoutUntil: string | null };
type Handlers = { message: (m: ShMessage) => void; update: (m: ShMessage) => void };

type ServerCtx = {
  server: { id: number; slug: string; name: string; about: string; ownerId: number | null };
  me: Me;
  roles: ShRole[];
  everyoneId: number;
  channels: ShChannel[];
  members: ShMember[];
  voice: VoiceEntry[];
  live: boolean;
  colorOf: (userId: number | null) => string | undefined;
  subscribe: (channelId: number, h: Handlers) => () => void;
  markSeen: (channelId: number) => void;
  openChannels: () => void;
  toggleMembers: () => void;
  membersOpen: boolean;
  voiceState: VoiceState;
  joinVoice: (channelId: number) => void;
  leaveVoice: () => void;
  toggleMute: () => void;
  toggleDeafen: () => void;
  /** Открыть карточку участника (клик) или меню действий (правый клик) — как в Discord. */
  openMember: (who: { userId: number; nick: string; avatar: string | null }, at: Anchor, kind: 'card' | 'menu') => void;
};

/** Обработчики клика и правого клика по нику или аватару: карточка и меню участника. */
export function memberHandlers(open: ServerCtx['openMember'], who: { userId: number; nick: string; avatar: string | null }) {
  const rect = (el: Element): Anchor => {
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  };
  return {
    onClick: (e: React.MouseEvent) => {
      e.stopPropagation();
      open(who, rect(e.currentTarget), 'card');
    },
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      open(who, { x: e.clientX, y: e.clientY, w: 0, h: 0 }, 'menu');
    },
  };
}

const Ctx = createContext<ServerCtx | null>(null);
export function useServer(): ServerCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error('useServer вне ServerApp');
  return v;
}

/** Правила, которые действуют на канале: свои или категории. */
export function effectiveOverwrites(channels: ShChannel[], c: ShChannel): Overwrite[] {
  if (!c.synced) return c.overwrites;
  return channels.find((x) => x.id === c.parentId)?.overwrites ?? [];
}

export function channelIcon(kind: ShChannel['kind'], size = 18) {
  if (kind === 'voice') return <Volume2 size={size} aria-hidden="true" />;
  if (kind === 'roles') return <UserCheck size={size} aria-hidden="true" />;
  return <Hash size={size} aria-hidden="true" />;
}

const VOICE_MARK = '🔊 ';
const COLLAPSE_KEY = 'shader:collapsed';

type Props = {
  server: ServerCtx['server'];
  servers: { id: number; slug: string; name: string; icon: string | null }[];
  me: Me;
  roles: ShRole[];
  everyoneId: number;
  channels: ShChannel[];
  members: ShMember[];
  unread: Record<number, boolean>;
  voice: VoiceEntry[];
  canSettings: boolean;
  syncedAt: number;
  startAfter: number;
  /** STUN/TURN для голоса — из настроек сайта */
  ice: RTCIceServer[];
  children: React.ReactNode;
};

export function ServerApp(props: Props) {
  const { server, me, roles, everyoneId, channels, canSettings } = props;
  const router = useRouter();
  const segment = useSelectedLayoutSegment();
  const currentId = segment && /^\d+$/.test(segment) ? Number(segment) : null;
  const current = channels.find((c) => c.id === currentId) ?? null;
  const [unread, setUnread] = useState(props.unread);
  const [voice, setVoice] = useState(props.voice);
  const [onlineSet, setOnlineSet] = useState<Set<number> | null>(null);
  const [live, setLive] = useState(false);
  const [drawer, setDrawer] = useState<'none' | 'channels'>('none');
  const [membersOpen, setMembersOpen] = useState(true);
  const [collapsed, setCollapsed] = useState<number[]>([]);
  const [pop, setPop] = useState<PopState | null>(null);
  const closePop = useCallback(() => setPop(null), []);
  const listeners = useRef(new Map<number, Set<Handlers>>());
  const currentRef = useRef(currentId);
  currentRef.current = currentId;
  const lastId = useRef(props.startAfter);
  const lastSig = useRef(0);

  // «в сети» обновляет поток сервера раз в 30 с
  const members = useMemo(
    () => (onlineSet ? props.members.map((m) => ({ ...m, online: onlineSet.has(m.id) || m.id === me.id })) : props.members),
    [props.members, onlineSet, me.id],
  );
  const v = useVoice(me.id, voice, props.ice);
  // себя показываем в голосовом сразу, не дожидаясь потока сервера
  const voiceShown = useMemo(() => {
    const others = voice.filter((x) => x.userId !== me.id);
    const mine = voice.find((x) => x.userId === me.id);
    if (!v.state.channelId) return others;
    return [...others, { channelId: v.state.channelId, userId: me.id, nick: me.nick, avatar: me.avatar, muted: v.state.muted || !v.state.canSpeak, ...(mine && mine.channelId === v.state.channelId ? { muted: mine.muted } : {}) }];
  }, [voice, v.state.channelId, v.state.muted, v.state.canSpeak, me.id, me.nick, me.avatar]);
  const onSignalRef = useRef(v.onSignal);
  onSignalRef.current = v.onSignal;

  useEffect(() => {
    try { setCollapsed(JSON.parse(localStorage.getItem(COLLAPSE_KEY) ?? '[]')); } catch {}
    if (window.matchMedia('(max-width: 1100px)').matches) setMembersOpen(false);
  }, []);
  useEffect(() => {
    setDrawer('none');
    setPop(null);
  }, [segment]);

  // В голосе — значок 🔊 в заголовке вкладки. По нему и лаунчер показывает «В голосе», пока открыт сайт семьи.
  const inVoice = !!v.state.channelId;
  useEffect(() => {
    if (!inVoice) return;
    const fix = () => {
      if (!document.title.startsWith(VOICE_MARK)) document.title = VOICE_MARK + document.title;
    };
    fix();
    const mo = new MutationObserver(fix);
    mo.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      mo.disconnect();
      if (document.title.startsWith(VOICE_MARK)) document.title = document.title.slice(VOICE_MARK.length);
    };
  }, [inVoice]);

  // ── поток сервера ──
  useEffect(() => {
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const connect = () => {
      es = new EventSource(`/api/shader/stream?s=${server.id}&after=${lastId.current}&sig=${lastSig.current}&since=${props.syncedAt}`);
      es.onopen = () => setLive(true);
      es.addEventListener('hello', (e) => {
        lastSig.current = Math.max(lastSig.current, Number((JSON.parse((e as MessageEvent).data) as { sig: number }).sig) || 0);
      });
      es.addEventListener('message', (e) => {
        const m = JSON.parse((e as MessageEvent).data) as ShMessage;
        lastId.current = Math.max(lastId.current, m.id);
        listeners.current.get(m.channelId)?.forEach((h) => h.message(m));
        if (m.channelId !== currentRef.current && m.userId !== me.id && !m.deleted) setUnread((u) => (u[m.channelId] ? u : { ...u, [m.channelId]: true }));
      });
      es.addEventListener('update', (e) => {
        const m = JSON.parse((e as MessageEvent).data) as ShMessage;
        listeners.current.get(m.channelId)?.forEach((h) => h.update(m));
      });
      es.addEventListener('online', (e) => setOnlineSet(new Set(JSON.parse((e as MessageEvent).data) as number[])));
      es.addEventListener('voice', (e) => setVoice(JSON.parse((e as MessageEvent).data) as VoiceEntry[]));
      es.addEventListener('signal', (e) => {
        const sig = JSON.parse((e as MessageEvent).data) as Signal;
        lastSig.current = Math.max(lastSig.current, sig.id);
        void onSignalRef.current(sig);
      });
      es.addEventListener('perms', () => router.refresh());
      es.addEventListener('kicked', () => {
        es?.close();
        router.push('/shader/s');
      });
      es.addEventListener('logout', () => {
        es?.close();
        window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
      });
      es.onerror = () => {
        setLive(false);
        if (es?.readyState === EventSource.CLOSED && !stopped) retry = setTimeout(connect, 4000);
      };
    };
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      es?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server.id]);

  const subscribe = useCallback((channelId: number, h: Handlers) => {
    const set = listeners.current.get(channelId) ?? new Set();
    set.add(h);
    listeners.current.set(channelId, set);
    return () => void set.delete(h);
  }, []);
  const markSeen = useCallback((channelId: number) => setUnread((u) => (u[channelId] ? { ...u, [channelId]: false } : u)), []);

  const sortedRoles = useMemo(() => [...roles].sort((a, b) => b.position - a.position), [roles]);
  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const colorOf = useCallback(
    (userId: number | null) => {
      if (!userId) return undefined;
      const m = memberById.get(userId);
      if (!m) return undefined;
      return sortedRoles.find((r) => r.color && m.roleIds.includes(r.id))?.color ?? undefined;
    },
    [memberById, sortedRoles],
  );

  const toggleCat = (id: number) => {
    setCollapsed((c) => {
      const next = c.includes(id) ? c.filter((x) => x !== id) : [...c, id];
      localStorage.setItem(COLLAPSE_KEY, JSON.stringify(next));
      return next;
    });
  };

  const value: ServerCtx = {
    server, me, roles, everyoneId, channels, members, voice: voiceShown, live, colorOf, subscribe, markSeen,
    openChannels: () => setDrawer('channels'),
    toggleMembers: () => setMembersOpen((o) => !o),
    membersOpen,
    voiceState: v.state,
    joinVoice: (id) => void v.join(id),
    leaveVoice: () => void v.leave(),
    toggleMute: v.toggleMute,
    toggleDeafen: v.toggleDeafen,
    openMember: (who, at, kind) => setPop({ ...who, anchor: at, kind }),
  };
  const canMention = !!current && current.kind === 'text' && has(current.perms, P.SEND) && (!me.timeoutUntil || me.isOwner);

  // ── дерево каналов ──
  const everyone = roles.find((r) => r.isEveryone);
  const isPrivate = (c: ShChannel) => !!everyone && !has(channelPerms(basePerms(roles, new Set(), false), everyoneId, new Set(), effectiveOverwrites(channels, c)), P.VIEW);
  const byPos = (a: ShChannel, b: ShChannel) => (a.kind === 'voice' ? 1 : 0) - (b.kind === 'voice' ? 1 : 0) || a.position - b.position || a.id - b.id;
  const loose = channels.filter((c) => c.parentId === null && c.kind !== 'category').sort(byPos);
  const cats = channels.filter((c) => c.kind === 'category').sort((a, b) => a.position - b.position);
  const kids = (id: number) => channels.filter((c) => c.parentId === id).sort(byPos);
  const vs = v.state;
  const voiceChannel = channels.find((c) => c.id === vs.channelId);

  const item = (c: ShChannel, inPrivate = false) => {
    const here = voiceShown.filter((x) => x.channelId === c.id);
    const href = `/shader/s/${server.slug}/${c.id}`;
    return (
      <li key={c.id}>
        <Link
          href={href}
          className="sh-ch"
          aria-current={c.id === currentId ? 'page' : undefined}
          data-unread={unread[c.id] && c.id !== currentId ? '' : undefined}
          onClick={() => {
            if (c.kind === 'voice' && vs.channelId !== c.id && has(c.perms, P.CONNECT)) v.join(c.id);
          }}
        >
          {channelIcon(c.kind)}
          <span className="sh-ch__name">{c.emoji && <span className="sh-ch__emoji">{c.emoji}</span>}{c.name}</span>
          {!inPrivate && isPrivate(c) && <Lock size={13} className="sh-ch__lock" aria-label="Закрытый канал" />}
        </Link>
        {here.length > 0 && (
          <ul className="sh-ch__voice">
            {here.map((x) => (
              <li key={x.userId} data-speaking={vs.speaking.has(x.userId) && vs.channelId === c.id ? '' : undefined}>
                <button type="button" className="sh-ch__who" {...memberHandlers(value.openMember, { userId: x.userId, nick: x.nick, avatar: x.avatar })}>
                  <Avatar nick={x.nick} src={x.avatar} size={22} />
                  <span style={{ color: colorOf(x.userId) }}>{x.nick}</span>
                  {x.muted && <MicOff size={13} aria-label="Микрофон выключен" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </li>
    );
  };

  // ── участники справа ──
  const visibleTo = current
    ? members.filter((m) => {
        if (m.id === server.ownerId) return true;
        const set = new Set(m.roleIds);
        return has(channelPerms(basePerms(roles, set, false), everyoneId, set, effectiveOverwrites(channels, current)), P.VIEW);
      })
    : members;
  const hoisted = sortedRoles.filter((r) => r.hoist && !r.isEveryone);
  const groups: { key: string; title: string; list: ShMember[] }[] = [];
  const placed = new Set<number>();
  for (const r of hoisted) {
    const list = visibleTo.filter((m) => m.online && !placed.has(m.id) && m.roleIds.includes(r.id));
    list.forEach((m) => placed.add(m.id));
    if (list.length) groups.push({ key: `r${r.id}`, title: r.name, list });
  }
  const online = visibleTo.filter((m) => m.online && !placed.has(m.id));
  if (online.length) groups.push({ key: 'on', title: 'В сети', list: online });
  const offline = visibleTo.filter((m) => !m.online);
  if (offline.length) groups.push({ key: 'off', title: 'Не в сети', list: offline });

  return (
    <Ctx.Provider value={value}>
      <div className="sh-server" data-drawer={drawer} data-members={membersOpen && current?.kind !== 'voice' && segment !== 'settings' ? '' : undefined}>
        <div className="sh-scrim" onClick={() => setDrawer('none')} aria-hidden="true" />
        <div className="sh-left">
          <nav className="sh-rail" aria-label="Серверы">
            <Link href="/shader" className="sh-rail__btn sh-rail__home" title="SHADER — главная"><BatMark size={30} /></Link>
            <Link href="/shader/dm" className="sh-rail__btn sh-rail__dm" title="Личные сообщения" aria-label="Личные сообщения">
              <MessageCircle size={22} aria-hidden="true" />
            </Link>
            <span className="sh-rail__sep" aria-hidden="true" />
            {props.servers.map((s) => (
              <Link key={s.id} href={`/shader/s/${s.slug}`} className="sh-rail__btn" aria-current={s.id === server.id ? 'page' : undefined} title={s.name}>
                {s.icon ? <img src={s.icon} alt="" width={48} height={48} className="sh-rail__img" decoding="async" /> : s.name.slice(0, 1)}
              </Link>
            ))}
          </nav>
          <aside className="sh-channels" aria-label="Каналы">
            <header className="sh-channels__head">
              <span className="sh-channels__title">{server.name}</span>
              {canSettings && (
                <Link href={`/shader/s/${server.slug}/settings`} className="icon-btn" aria-label="Настройки сервера" title="Настройки сервера">
                  <Settings size={18} />
                </Link>
              )}
              <button type="button" className="icon-btn sh-only-mobile" aria-label="Закрыть" onClick={() => setDrawer('none')}><X size={18} /></button>
            </header>
            <div className="sh-channels__list">
              <ul className="sh-chlist">{loose.map((c) => item(c))}</ul>
              {cats.map((cat) => {
                const list = kids(cat.id);
                const shut = collapsed.includes(cat.id);
                // Закрытая категория (например, «для старших») помечается один раз в заголовке, а не замком на каждом канале.
                const closed = isPrivate(cat);
                return (
                  <section key={cat.id} className="sh-cat" data-private={closed ? '' : undefined}>
                    <button type="button" className="sh-cat__head" aria-expanded={!shut} onClick={() => toggleCat(cat.id)}>
                      {shut ? <ChevronRight size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                      <span className="sh-cat__name">{cat.name}</span>
                      {closed && <span className="sh-cat__tag"><Lock size={10} aria-hidden="true" />закрытая</span>}
                    </button>
                    <ul className="sh-chlist">{list.filter((c) => !shut || c.id === currentId || unread[c.id] || voiceShown.some((x) => x.channelId === c.id)).map((c) => item(c, closed && isPrivate(c)))}</ul>
                  </section>
                );
              })}
            </div>
            {vs.channelId && voiceChannel && (
              <div className="sh-voicebar" role="status">
                <div className="sh-voicebar__info">
                  <b className="sh-voicebar__state">{vs.connecting ? 'Подключение…' : 'Голос подключён'}</b>
                  <Link href={`/shader/s/${server.slug}/${voiceChannel.id}`} className="sh-voicebar__ch">{voiceChannel.emoji}{voiceChannel.name}</Link>
                </div>
                <button type="button" className="icon-btn" aria-label="Отключиться" title="Отключиться" onClick={() => void v.leave()}><PhoneOff size={18} /></button>
              </div>
            )}
            {vs.error && <p className="sh-voicebar__err" role="alert">{vs.error}</p>}
            {vs.channelId && vs.trouble.size > 0 && (
              <p className="sh-voicebar__err" role="alert">
                Нет связи с {[...vs.trouble].map((id) => members.find((m) => m.id === id)?.nick ?? 'участником').join(', ')}: сеть не пропускает прямой звонок.
                {props.ice.length < 2 && ' Нужен TURN-сервер — его включает администратор в админке, раздел «Голос».'}
              </p>
            )}
            <footer className="sh-me">
              <Avatar nick={me.nick} src={me.avatar} size={34} />
              <span className="sh-me__name">
                <b style={{ color: colorOf(me.id) }}>{me.nick}</b>
                <span className="sh-muted">{live ? 'в сети' : 'подключение…'}</span>
              </span>
              <button type="button" className="icon-btn" aria-pressed={vs.muted} aria-label={vs.muted ? 'Включить микрофон' : 'Выключить микрофон'} title={vs.muted ? 'Включить микрофон' : 'Выключить микрофон'} onClick={v.toggleMute}>
                {vs.muted ? <MicOff size={18} /> : <Mic size={18} />}
              </button>
              <button type="button" className="icon-btn" aria-pressed={vs.deafened} aria-label={vs.deafened ? 'Включить звук' : 'Выключить звук'} title={vs.deafened ? 'Включить звук' : 'Выключить звук'} onClick={v.toggleDeafen}>
                {vs.deafened ? <HeadphoneOff size={18} /> : <Headphones size={18} />}
              </button>
            </footer>
          </aside>
        </div>

        <main className="sh-main">{props.children}</main>

        {current && current.kind !== 'voice' && (
          <aside className="sh-members" aria-label="Участники">
            {groups.map((g) => (
              <section key={g.key}>
                <h3 className="sh-members__title">{g.title} — {g.list.length}</h3>
                <ul>
                  {g.list.map((m) => (
                    <li key={m.id}>
                      <button
                        type="button"
                        className="sh-member"
                        data-offline={m.online ? undefined : ''}
                        aria-expanded={pop?.userId === m.id && pop.kind === 'card'}
                        title={m.nick}
                        {...memberHandlers(value.openMember, { userId: m.id, nick: m.nick, avatar: m.avatar })}
                      >
                        <span className="sh-member__ava">
                          <Avatar nick={m.nick} src={m.avatar} size={32} />
                          <i className={`sh-dot ${m.online ? 'sh-dot--on' : ''}`} aria-hidden="true" />
                        </span>
                        <span className="sh-member__nick" style={{ color: colorOf(m.id) }}>{m.nick}</span>
                        {m.id === server.ownerId && <Crown size={14} className="sh-member__crown" aria-label="Владелец" />}
                        {m.timeoutUntil && <Timer size={14} className="sh-member__to" aria-label="Тайм-аут" />}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </aside>
        )}
        {pop && (
          <MemberPop
            key={`${pop.userId}:${pop.kind}`}
            pop={pop}
            me={me}
            serverId={server.id}
            ownerId={server.ownerId}
            roles={roles}
            members={members}
            canMention={canMention}
            onClose={closePop}
            onOpen={setPop}
          />
        )}
      </div>
    </Ctx.Provider>
  );
}

/** Шапка канала: на телефоне — кнопки «каналы» и «участники». */
export function ChannelHeader({ channel, children }: { channel: ShChannel; children?: React.ReactNode }) {
  const s = useServer();
  return (
    <header className="sh-chanhead">
      <button type="button" className="icon-btn sh-only-mobile" aria-label="Каналы" onClick={s.openChannels}><Menu size={20} /></button>
      <span className="sh-chanhead__icon">{channelIcon(channel.kind, 20)}</span>
      <h1 className="sh-chanhead__name">{channel.emoji}{channel.name}</h1>
      {channel.topic && <span className="sh-chanhead__topic">{channel.topic}</span>}
      <span className="sh-chanhead__end">
        {children}
        {channel.kind !== 'voice' && (
          <button type="button" className="icon-btn" aria-pressed={s.membersOpen} aria-label="Участники" title="Участники" onClick={s.toggleMembers}><Users size={20} /></button>
        )}
      </span>
    </header>
  );
}
