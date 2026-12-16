import { ArrowRight, AppWindow, KeyRound, LogIn, Mic, Server, ShieldCheck, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { headers } from 'next/headers';
import { SectionLink } from '@/components/SectionLink';
import { AppIcon } from '@/components/shader/AppIcon';
import { Bat3D } from '@/components/shader/Bat';
import { getCurrentUser } from '@/lib/auth';
import { LAUNCHER_UA } from '@/lib/config';
import { db } from '@/lib/db';
import { getApps, serverCards } from '@/lib/shader/server';

export default async function ShaderHome() {
  const me = await getCurrentUser();
  const inLauncher = ((await headers()).get('user-agent') ?? '').includes(LAUNCHER_UA);
  const apps = (await getApps()).filter((a) => !(inLauncher && a.kind === 'launcher'));

  if (!me) {
    return (
      <div className="sh-page">
        <section className="sh-hero">
          <Bat3D width={600} className="sh-hero__bat" />
          <h1 className="sh-hero__title">Один аккаунт — пропуск ко всему</h1>
          <p className="sh-hero__sub">
            SHADER открывает серверы с каналами и ролями как в Discord, голосовые комнаты и программы. Вход — тем же
            аккаунтом, что и на сайте Arrestov.
          </p>
          <div className="sh-hero__cta">
            <Link href="/login?next=%2Fshader" className="btn btn--accent"><LogIn size={18} /> Войти</Link>
            <Link href="/login?mode=register&next=%2Fshader" className="btn btn--ghost"><UserPlus size={18} /> Создать аккаунт</Link>
          </div>
        </section>
        <AppsStrip apps={apps} />
      </div>
    );
  }

  const [servers, [sec]] = await Promise.all([
    serverCards(me.id),
    db()<{ mfa: boolean }[]>`select totp_enabled_at is not null as mfa from users where id = ${me.id}`,
  ]);
  return (
    <div className="sh-page">
      <section className="sh-hero sh-hero--me">
        <div className="sh-hero__text">
          <p className="sh-kicker">Пропуск SHADER</p>
          <h1 className="sh-hero__title">Привет, {me.nick}</h1>
          <p className="sh-hero__sub">Ваш аккаунт Arrestov работает здесь: серверы, голосовые и программы — без отдельной регистрации.</p>
          <div className="sh-chips">
            <span className="sh-chip"><KeyRound size={15} aria-hidden="true" /> {me.nick}</span>
            {sec?.mfa ? (
              <span className="sh-chip sh-chip--ok"><ShieldCheck size={15} aria-hidden="true" /> Двухэтапный вход включён</span>
            ) : (
              <SectionLink hard={inLauncher} href="/profile#security" className="sh-chip sh-chip--warn"><ShieldCheck size={15} aria-hidden="true" /> Включите двухэтапный вход</SectionLink>
            )}
          </div>
        </div>
        <Bat3D width={320} className="sh-hero__bat sh-hero__bat--side" />
      </section>

      <section className="sh-section">
        <div className="sh-section__head">
          <h2 className="sh-h2"><Server size={20} aria-hidden="true" /> Серверы</h2>
          <Link href="/shader/s" className="sh-more">Все <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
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
      </section>

      <AppsStrip apps={apps} />
    </div>
  );
}

function AppsStrip({ apps }: { apps: Awaited<ReturnType<typeof getApps>> }) {
  return (
    <section className="sh-section">
      <div className="sh-section__head">
        <h2 className="sh-h2"><AppWindow size={20} aria-hidden="true" /> Программы</h2>
        <Link href="/shader/apps" className="sh-more">Каталог <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
      <div className="sh-grid sh-grid--apps">
        {apps.map((a) => (
          <Link key={a.id} href="/shader/apps" className="sh-card sh-app-mini">
            <span className="sh-app__icon"><AppIcon icon={a.icon} /></span>
            <span>
              <b>{a.name}</b>
              <span className="sh-muted">{a.kind === 'soon' ? 'Скоро' : a.tagline}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
