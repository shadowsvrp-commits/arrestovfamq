import { BadgeCheck, Calendar, Hash, MessageCircle, Server } from 'lucide-react';
import { DiscordIcon } from '@/components/BrandIcons';
import { Avatar } from '@/components/Avatar';
import { RolePill } from '@/components/RolePill';
import { StaffBadge } from '@/components/StaffBadge';
import type { Profile } from '@/lib/queries';

/** Карточка-табличка профиля: портрет в рамке, ник, должность, роль и цифры. */
export function ProfileCard({ p, children }: { p: Profile; children?: React.ReactNode }) {
  return (
    <section className="panel pcard" data-frame={p.frame} aria-label={`Профиль ${p.nick}`}>
      <div className="pcard__top">
        <div className="pcard__portrait">
          <Avatar nick={p.nick} role={p.role} src={p.avatar} frame={p.frame} size={132} />
          <span className="pcard__lvl" title="Уровень">{p.level}<small>LVL</small></span>
        </div>
        <div className="pcard__who">
          <h1 className="pcard__nick">{p.nick}</h1>
          {p.gameName && <p className="pcard__game">{p.gameName}</p>}
          {p.title && <p className="pcard__title">{p.title}</p>}
          <div className="pcard__pills">
            <RolePill role={p.role} />
            <StaffBadge level={p.staffLevel} />
          </div>
        </div>
      </div>

      {p.bio && <p className="pcard__bio">{p.bio}</p>}

      <dl className="pcard__facts">
        {p.mainServer && (
          <div><dt><Server size={15} aria-hidden="true" /> Сервер</dt><dd>{p.mainServer}</dd></div>
        )}
        {p.staticId && (
          <div><dt><Hash size={15} aria-hidden="true" /> Статик</dt><dd className="mono">{p.staticId}</dd></div>
        )}
        {p.discordLinked ? (
          <div>
            <dt><DiscordIcon size={15} /> Discord</dt>
            <dd className="pcard__dc" title="Привязан через Discord">@{p.discordLinked.username} <BadgeCheck size={15} aria-label="подтверждён" /></dd>
          </div>
        ) : (
          p.discord && <div><dt><MessageCircle size={15} aria-hidden="true" /> Discord</dt><dd>{p.discord}</dd></div>
        )}
        <div><dt><Calendar size={15} aria-hidden="true" /> На сайте с</dt><dd>{p.joined}</dd></div>
      </dl>

      <div className="stats">
        <div className="stat"><b>{p.arrests}</b><span>Дела</span></div>
        <div className="stat"><b>{p.videos}</b><span>Ролики</span></div>
        <div className="stat"><b>{p.events}</b><span>Сборы</span></div>
        <div className="stat"><b>{p.xp}</b><span>XP</span></div>
      </div>
      {children}
    </section>
  );
}
