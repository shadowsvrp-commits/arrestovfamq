import { ChevronRight, LogIn, MessageCircle, Mic, ShieldCheck, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { AppLink } from '@/components/AppLink';
import { getCurrentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { dmUnreadTotal } from '@/lib/shader/dm';
import { serverCards } from '@/lib/shader/server';

const plural = (n: number, one: string, few: string, many: string) => {
  const d = n % 10, h = n % 100;
  return d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
};

/** Главная SHADER — только ваши серверы: аватарка, название, кто в сети, сколько участников и кто в голосе. */
export default async function ShaderHome() {
  const me = await getCurrentUser();

  if (!me) {
    return (
      <div className="sh-home">
        <header className="sh-home__head">
          <div>
            <h1 className="sh-home__word">SHADER</h1>
            <p className="sh-home__sub">Серверы с каналами, ролями и голосом. Войдите, чтобы увидеть свои.</p>
          </div>
        </header>
        <div className="sh-hero__cta">
          <Link href="/login?next=%2Fshader" className="btn btn--accent"><LogIn size={18} /> Войти</Link>
          <Link href="/login?mode=register&next=%2Fshader" className="btn btn--ghost"><UserPlus size={18} /> Создать аккаунт</Link>
        </div>
      </div>
    );
  }

  const [servers, unread, [sec]] = await Promise.all([
    serverCards(me.id),
    dmUnreadTotal(me.id),
    db()<{ mfa: boolean }[]>`select totp_enabled_at is not null as mfa from users where id = ${me.id}`,
  ]);
  return (
    <div className="sh-home">
      <header className="sh-home__head">
        <div>
          <h1 className="sh-home__word">SHADER</h1>
          <p className="sh-home__sub">Ваши серверы</p>
        </div>
        {!sec?.mfa && (
          <Link href="/profile#security" className="sh-chip sh-chip--warn"><ShieldCheck size={15} aria-hidden="true" /> Включите двухэтапный вход</Link>
        )}
      </header>

      <div className="sh-home__grid">
        {servers.map((s) => (
          <AppLink key={s.id} href={`/shader/s/${s.slug}`} className="sh-srv">
            <span className="sh-srv__top">
              <span className="sh-srv__icon" aria-hidden="true">
                {s.icon ? <img src={s.icon} alt="" width={64} height={64} decoding="async" /> : s.name.slice(0, 1)}
              </span>
              <span style={{ minWidth: 0 }}>
                <h2 className="sh-srv__name">{s.name}</h2>
                {s.about && <p className="sh-srv__about">{s.about}</p>}
              </span>
            </span>
            <span className="sh-srv__stats">
              <span className="sh-srv__stat"><i className="sh-dot sh-dot--on" aria-hidden="true" /> {s.online} <span className="sh-muted">в сети</span></span>
              <span className="sh-srv__stat"><Users size={14} aria-hidden="true" /> {s.members} <span className="sh-muted">{plural(s.members, 'участник', 'участника', 'участников')}</span></span>
              {s.voice > 0 && <span className="sh-srv__stat"><Mic size={14} aria-hidden="true" /> {s.voice} <span className="sh-muted">в голосе</span></span>}
            </span>
          </AppLink>
        ))}
        {servers.length === 0 && <p className="sh-muted">Вы пока не состоите ни на одном сервере.</p>}
      </div>

      <AppLink href="/shader/dm" className="sh-home__dm">
        <MessageCircle size={20} aria-hidden="true" />
        <b>Личные сообщения</b>
        {unread > 0 && <span className="dm-badge">{unread > 99 ? '99+' : unread}</span>}
        <ChevronRight size={18} className="sh-muted" aria-hidden="true" />
      </AppLink>
    </div>
  );
}
