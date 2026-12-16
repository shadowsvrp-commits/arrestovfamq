import { ArrowRight, Mic, Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { requireMember } from '@/lib/guard';
import { serverCards } from '@/lib/shader/server';

export const metadata: Metadata = { title: 'Серверы' };

export default async function ServersPage() {
  const me = await requireMember('/shader/s');
  const servers = await serverCards(me.id);
  return (
    <div className="sh-page">
      <header className="sh-page__head">
        <p className="sh-kicker">Сообщества</p>
        <h1 className="sh-h1">Серверы</h1>
        <p className="sh-muted">Каналы, роли и голосовые — как в Discord, со входом через ваш аккаунт.</p>
      </header>
      <div className="sh-grid">
        {servers.map((s) => (
          <Link key={s.id} href={`/shader/s/${s.slug}`} className="sh-card sh-server-card">
            <span className="sh-server-card__icon" aria-hidden="true">{s.name.slice(0, 1)}</span>
            <span className="sh-server-card__body">
              <b>{s.name}</b>
              <span className="sh-muted">{s.about}</span>
              <span className="sh-server-card__stats">
                <span><i className="sh-dot sh-dot--on" /> {s.online} в сети</span>
                <span><Users size={14} aria-hidden="true" /> {s.members}</span>
                {s.voice > 0 && <span><Mic size={14} aria-hidden="true" /> {s.voice} в голосе</span>}
              </span>
            </span>
            <ArrowRight size={18} className="sh-card__go" aria-hidden="true" />
          </Link>
        ))}
        {servers.length === 0 && <p className="sh-muted">Вы пока не состоите ни на одном сервере.</p>}
      </div>
    </div>
  );
}
