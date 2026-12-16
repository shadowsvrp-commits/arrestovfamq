import { Download, LogIn, MonitorDown, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { SectionLink } from './SectionLink';
import type { CurrentUser, SavedAccount } from '@/lib/auth';
import { DISCORD_URL } from '@/lib/config';
import { AccountMenu } from './AccountMenu';
import { Appearance, type Prefs } from './Appearance';
import { AdminHotkey } from './AdminHotkey';
import { Cta } from './Cta';
import { DiscordIcon } from './BrandIcons';
import { Brand } from './Logo';
import { BatMark } from './shader/Bat';
import { NavLinks } from './NavLinks';
import { STAFF_LABEL } from '@/lib/staff';

type Props = {
  user: CurrentUser | null;
  level: number | null;
  saved: SavedAccount[];
  /** Ссылка на установщик лаунчера из админки; пустая — кнопки нет. */
  launcherUrl: string;
  inLauncher: boolean;
  /** Открыт в лаунчере 1.0.x: он сам не обновится, просим один раз скачать новый. */
  oldLauncher?: boolean;
  prefs: Prefs;
  children: React.ReactNode;
};

export function Shell({ user, level, saved, launcherUrl, inLauncher, oldLauncher = false, prefs, children }: Props) {
  const isStaff = !!user && user.staffLevel >= 1;
  return (
    <div className="app">
      {/* Телефон: меню сверху */}
      <header className="topbar">
        <div className="topbar__row">
          <Link href="/" className="brand" aria-label="Arrestov — на главную">
            <Brand />
          </Link>
          <div className="topbar__actions">
            {!user && <Appearance initial={prefs} variant="icon" />}
            <SectionLink hard={inLauncher} href="/shader" className="icon-btn icon-btn--shader" aria-label="SHADER — серверы и программы" title="SHADER">
              <BatMark size={26} />
            </SectionLink>
            <a className="icon-btn icon-btn--discord" href={DISCORD_URL} target="_blank" rel="noopener noreferrer" aria-label="Discord семьи">
              <DiscordIcon />
            </a>
            {isStaff && (
              <Link href="/admin" className="icon-btn icon-btn--accent admin-mobile" aria-label="Админка">
                <ShieldCheck size={20} />
              </Link>
            )}
            {user ? (
              <AccountMenu key={user.id} prefs={prefs} variant="compact" nick={user.nick} role={user.role} level={level} saved={saved} avatar={user.avatar} frame={user.frame} />
            ) : (
              <Link href="/login" className="btn btn--accent btn--sm">
                <LogIn size={18} /> Войти
              </Link>
            )}
          </div>
        </div>
        {user && <NavLinks variant="tabs" />}
      </header>

      {/* ПК: боковое меню */}
      <aside className="sidebar">
        <Link href="/" className="brand" aria-label="Arrestov — на главную">
          <Brand />
        </Link>
        {user && <NavLinks variant="side" />}
        <div className="side-bottom">
          <Appearance initial={prefs} variant="side" />
          {isStaff && <Cta href="/admin" className="admin-mobile" icon={<ShieldCheck size={20} />} title="Админка" sub={STAFF_LABEL[user!.staffLevel]} />}
          <Cta href="/shader" hard={inLauncher} tone="shader" icon={<BatMark size={30} />} title="SHADER" sub="серверы и программы" />
          <Cta href={DISCORD_URL} external tone="discord" icon={<DiscordIcon />} title="Discord" sub="семьи" />
          {launcherUrl && !inLauncher && (
            <Cta href={launcherUrl} external tone="dark" className="launcher-dl" icon={<MonitorDown size={20} />} title="Лаунчер" sub="скачать для Windows" />
          )}
          {user ? (
            <AccountMenu key={user.id} prefs={prefs} variant="card" nick={user.nick} role={user.role} level={level} saved={saved} avatar={user.avatar} frame={user.frame} />
          ) : (
            <Link href="/login" className="btn btn--accent btn--block">
              <LogIn size={18} /> Войти
            </Link>
          )}
        </div>
      </aside>

      {isStaff && <AdminHotkey />}

      <main className="main" id="main">
        {oldLauncher && launcherUrl && (
          <div className="notice launcher-upd" role="status">
            <MonitorDown size={20} aria-hidden="true" />
            <span>
              Вышел новый лаунчер — теперь он <b>обновляется сам</b>. Скачайте установщик один раз и поставьте поверх старого:
              вход и аккаунты сохранятся.
            </span>
            <a href={launcherUrl} target="_blank" rel="noopener noreferrer" className="btn btn--accent btn--sm">
              <Download size={18} /> Скачать
            </a>
          </div>
        )}
        {children}
      </main>
      <footer className="footer">
        <p>Неофициальный сайт семьи. Не связан с Majestic RP и Rockstar Games.</p>
        <p className="footer__links">
          <Link href="/updates">Что нового</Link>
          <span aria-hidden="true">·</span>
          <SectionLink hard={inLauncher} href="/shader">SHADER</SectionLink>
          <span aria-hidden="true">·</span>
          <span>SHADOWS</span>
        </p>
      </footer>
    </div>
  );
}
