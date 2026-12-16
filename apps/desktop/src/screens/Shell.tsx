import { Bell, Compass, Gamepad2, Home, LogOut, MessageSquare, Search, Settings, Sparkles, UserRound, Users } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { get, post } from '../lib/api';
import { useSession, type Route } from '../lib/session';
import { Avatar, IconButton } from '../ui/kit';
import { BatMark, Wordmark } from '../ui/brand';
import { TitleBar } from '../ui/TitleBar';
import { Home as HomeScreen } from './Home';
import { ProfileView } from './Profile';
import { SettingsScreen } from './Settings';
import { Soon } from './Soon';

const NAV: { route: Route['name']; label: string; Icon: typeof Home }[] = [
  { route: 'home', label: 'Главная', Icon: Home },
  { route: 'messages', label: 'Сообщения', Icon: MessageSquare },
  { route: 'friends', label: 'Друзья', Icon: Users },
  { route: 'communities', label: 'Сообщества', Icon: Compass },
  { route: 'activity', label: 'Активность', Icon: Gamepad2 },
  { route: 'settings', label: 'Настройки', Icon: Settings },
];

type Notice = { id: number; kind: string; title: string; body: string; at: string; read: boolean };

export function Shell() {
  const { me, route, go, logout } = useSession();
  const [search, setSearch] = useState('');
  const [notices, setNotices] = useState<{ unread: number; items: Notice[] } | null>(null);
  const [bell, setBell] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const load = () => get<{ unread: number; items: Notice[] }>('/me/notifications').then(setNotices).catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  useEffect(() => {
    if (!bell) return;
    const close = (e: MouseEvent) => !bellRef.current?.contains(e.target as Node) && setBell(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [bell]);

  async function openBell() {
    setBell(!bell);
    if (!bell && notices?.unread) {
      await post('/me/notifications/read').catch(() => {});
      setNotices({ unread: 0, items: notices.items });
    }
  }

  function find(e: React.FormEvent) {
    e.preventDefault();
    const q = search.trim().replace(/^@/, '');
    if (/^[A-Za-z0-9_.]{3,32}$/.test(q)) go({ name: 'profile', username: q });
  }

  let page: ReactNode;
  if (route.name === 'home') page = <HomeScreen />;
  else if (route.name === 'profile') page = <ProfileView key={route.username ?? me.username} username={route.username ?? me.username} />;
  else if (route.name === 'settings') page = <SettingsScreen key={route.tab} tab={route.tab ?? 'account'} />;
  else page = <Soon section={route.name} />;

  const p = me.profile;
  return (
    <div className="shell">
      <aside className="side" aria-label="Разделы">
        <div className="side__brand" data-tauri-drag-region>
          <BatMark size={44} />
          <Wordmark className="side__word" />
        </div>
        <nav className="side__nav">
          {NAV.map(({ route: r, label, Icon }) => (
            <button key={r} type="button" className="side__link" aria-current={route.name === r ? 'page' : undefined} onClick={() => go({ name: r } as Route)}>
              <Icon size={19} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="side__section">
          <p className="side__title">Мои сообщества</p>
          <button type="button" className="side__empty" onClick={() => go({ name: 'communities' })}>
            <Sparkles size={16} aria-hidden="true" /> Появятся в версии 0.3
          </button>
        </div>
        <div className="side__me">
          <button type="button" className="side__me-card" onClick={() => go({ name: 'profile' })} aria-label="Мой профиль">
            <Avatar src={p.avatar} name={me.displayName} size={38} frame={p.frame} presence={p.presence} accent={p.accent} />
            <span className="side__me-text">
              <b>{me.displayName}</b>
              <small>@{me.username}</small>
            </span>
          </button>
          <IconButton label="Выйти" onClick={() => void logout()}>
            <LogOut size={17} />
          </IconButton>
        </div>
      </aside>
      <div className="main">
        <TitleBar>
          <form className="search" onSubmit={find} role="search">
            <Search size={16} aria-hidden="true" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Найти по имени пользователя…" aria-label="Поиск по SHADER" />
          </form>
          <div className="bell" ref={bellRef}>
            <IconButton label={notices?.unread ? `Уведомления: ${notices.unread} новых` : 'Уведомления'} onClick={openBell} aria-expanded={bell}>
              <Bell size={18} />
              {!!notices?.unread && <span className="bell__dot">{notices.unread > 9 ? '9+' : notices.unread}</span>}
            </IconButton>
            {bell && (
              <div className="bell__menu" role="menu" aria-label="Уведомления">
                <p className="bell__head">Уведомления</p>
                {!notices?.items.length && <p className="muted bell__empty">Пока пусто</p>}
                {notices?.items.slice(0, 8).map((n) => (
                  <div key={n.id} className="bell__item" data-unread={!n.read || undefined}>
                    <b>{n.title}</b>
                    {n.body && <span>{n.body}</span>}
                    <time>{new Date(n.at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}</time>
                  </div>
                ))}
                <button type="button" className="link bell__all" onClick={() => (setBell(false), go({ name: 'settings', tab: 'security' }))}>
                  Безопасность аккаунта →
                </button>
              </div>
            )}
          </div>
          <IconButton label="Мой профиль" onClick={() => go({ name: 'profile' })}>
            <UserRound size={18} />
          </IconButton>
        </TitleBar>
        <main className="page" id="page">
          {page}
        </main>
      </div>
    </div>
  );
}
