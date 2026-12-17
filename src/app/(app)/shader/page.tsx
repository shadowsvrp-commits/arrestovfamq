import { AppWindow, ArrowRight, BookOpenText, FileSignature, LogIn, Mic, Network, Server, ShieldCheck, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { cookies, headers } from 'next/headers';
import { AppLink } from '@/components/AppLink';
import { AppIcon } from '@/components/shader/AppIcon';
import { getCurrentUser } from '@/lib/auth';
import { appMode, PHONE_COOKIE } from '@/lib/config';
import { db } from '@/lib/db';
import { getApps, serverCards } from '@/lib/shader/server';

/** Знак: слово SHADER на фоне объёмной летучей мыши. */
function Stage({ children }: { children?: React.ReactNode }) {
  return (
    <section className="sh-stage">
      <img className="sh-stage__bat" src="/shader/bat-3d-1200.webp" srcSet="/shader/bat-3d-1200.webp 1200w, /shader/bat-3d-2400.webp 2400w" sizes="min(1100px, 100vw)" width={1200} height={406} alt="" aria-hidden="true" decoding="async" />
      <h1 className="sh-stage__word">SHADER</h1>
      {children}
    </section>
  );
}

const TILES = [
  { href: '/shader/s', Icon: Server, title: 'Серверы', text: 'Каналы, роли и голос' },
  { href: '/laws/ogp', Icon: FileSignature, title: 'Документы', text: 'Бланки, печати, QR' },
  { href: '/laws', Icon: BookOpenText, title: 'Памятка', text: 'Законы и поиск' },
  { href: '/staff', Icon: Network, title: 'Состав', text: 'Структура и должности' },
];

export default async function ShaderHome() {
  const me = await getCurrentUser();
  const mode = appMode((await headers()).get('user-agent') ?? '', (await cookies()).get(PHONE_COOKIE)?.value);
  const inApp = !!mode;
  // В приложении не показываем его же: ни лаунчер, ни «SHADER Desktop — скоро».
  const apps = (await getApps()).filter((a) => !(inApp && a.kind === 'launcher') && !(mode === 'desktop' && a.slug === 'shader-desktop'));

  if (!me) {
    return (
      <div className="sh-page">
        <Stage>
          <p className="sh-stage__sub">SHADER открывает серверы с каналами и ролями как в Discord, голосовые комнаты и программы.</p>
          <div className="sh-hero__cta">
            <Link href="/login?next=%2Fshader" className="btn btn--accent"><LogIn size={18} /> Войти</Link>
            <Link href="/login?mode=register&next=%2Fshader" className="btn btn--ghost"><UserPlus size={18} /> Создать аккаунт</Link>
          </div>
        </Stage>
      </div>
    );
  }

  const [servers, [sec]] = await Promise.all([
    serverCards(me.id),
    db()<{ mfa: boolean }[]>`select totp_enabled_at is not null as mfa from users where id = ${me.id}`,
  ]);
  return (
    <div className="sh-page">
      <Stage>
        <p className="sh-stage__sub">Привет, <b>{me.nick}</b></p>
        <p className="sh-stage__sub">Ваш аккаунт работает здесь: серверы, голосовые и программы — без отдельной регистрации.</p>
        {!sec?.mfa && (
          <Link href="/profile#security" className="sh-chip sh-chip--warn"><ShieldCheck size={15} aria-hidden="true" /> Включите двухэтапный вход</Link>
        )}
      </Stage>

      <nav className="sh-tiles" aria-label="Разделы">
        {TILES.map(({ href, Icon, title, text }) => (
          <AppLink key={href} href={href} className="sh-card sh-tile">
            <span className="sh-tile__icon"><Icon size={24} aria-hidden="true" /></span>
            <b>{title}</b>
            <span className="sh-muted">{text}</span>
          </AppLink>
        ))}
      </nav>

      <section className="sh-section">
        <div className="sh-section__head">
          <h2 className="sh-h2"><Server size={20} aria-hidden="true" /> Серверы</h2>
          <AppLink href="/shader/s" className="sh-more">Все <ArrowRight size={16} aria-hidden="true" /></AppLink>
        </div>
        <div className="sh-grid">
          {servers.map((s) => (
            <AppLink key={s.id} href={`/shader/s/${s.slug}`} className="sh-card sh-server-card">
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
            </AppLink>
          ))}
          {servers.length === 0 && <p className="sh-muted">Вы пока не состоите ни на одном сервере.</p>}
        </div>
      </section>

      {apps.length > 0 && (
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
      )}
    </div>
  );
}
