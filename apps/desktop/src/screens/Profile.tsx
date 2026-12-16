import { CalendarDays, ExternalLink, Pencil } from 'lucide-react';
import { get } from '../lib/api';
import { useSession } from '../lib/session';
import { STATUS_LABEL, type PublicUser } from '../lib/types';
import { Avatar, Button, Spinner, useAsync } from '../ui/kit';

export function ProfileCard({ user, onEdit }: { user: PublicUser; onEdit?: () => void }) {
  const p = user.profile;
  const presence = p.presence;
  return (
    <article className="pcard" data-effect={p.effect} data-theme-user={p.theme} style={{ ['--accent-user' as string]: p.accent, ['--banner' as string]: p.bannerColor }}>
      <div className="pcard__banner">{p.banner && <img src={p.banner} alt="" decoding="async" />}</div>
      <div className="pcard__body">
        <div className="pcard__top">
          <Avatar src={p.avatar} name={user.displayName} size={112} frame={p.frame} presence={presence} accent={p.accent} />
          {onEdit && (
            <Button variant="ghost" onClick={onEdit}>
              <Pencil size={15} /> Редактировать профиль
            </Button>
          )}
        </div>
        <h1 className="pcard__name">{user.displayName}</h1>
        <p className="pcard__user">@{user.username}</p>
        {presence && (
          <p className="pcard__status">
            <span className="pill" data-presence={presence}>
              {STATUS_LABEL[presence]}
            </span>
            {p.statusText && <span className="muted">{p.statusText}</span>}
          </p>
        )}
        {p.bio && (
          <section className="pcard__sec">
            <h2>О себе</h2>
            <p className="pcard__bio">{p.bio}</p>
          </section>
        )}
        {user.badges.length > 0 && (
          <section className="pcard__sec">
            <h2>Значки</h2>
            <ul className="badges">
              {user.badges.map((b) => (
                <li key={b.code} className="badge" data-badge={b.code} title={b.description}>
                  {b.name}
                </li>
              ))}
            </ul>
          </section>
        )}
        {p.links.length > 0 && (
          <section className="pcard__sec">
            <h2>Ссылки</h2>
            <ul className="plinks">
              {p.links.map((l) => (
                <li key={l.url}>
                  <a href={l.url} target="_blank" rel="noopener noreferrer nofollow">
                    <ExternalLink size={14} aria-hidden="true" /> {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
        {user.joinedAt && (
          <p className="pcard__joined muted">
            <CalendarDays size={14} aria-hidden="true" /> В SHADER с {new Date(user.joinedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}
          </p>
        )}
      </div>
    </article>
  );
}

export function ProfileView({ username }: { username: string }) {
  const { go, me } = useSession();
  const { data, error, loading } = useAsync((s) => get<PublicUser>(`/users/${encodeURIComponent(username)}`, s), [username, me]);
  if (loading && !data) return <Spinner />;
  if (error || !data)
    return (
      <div className="soon">
        <h1>Не найдено</h1>
        <p className="muted">{error ?? 'Пользователь не найден'}</p>
      </div>
    );
  return (
    <div className="profile-page">
      <ProfileCard user={data} onEdit={data.self ? () => go({ name: 'settings', tab: 'profile' }) : undefined} />
    </div>
  );
}
