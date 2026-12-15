import { LogIn, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import type { CurrentUser } from '@/lib/auth';
import { DISCORD_URL } from '@/lib/config';
import { AccountMenu } from './AccountMenu';
import { AdminHotkey } from './AdminHotkey';
import { DiscordIcon } from './BrandIcons';
import { Brand } from './Logo';
import { NavLinks } from './NavLinks';

type Props = { user: CurrentUser | null; level: number | null; children: React.ReactNode };

export function Shell({ user, level, children }: Props) {
  const isAdmin = user?.role === 'admin';
  return (
    <div className="app">
      {/* Телефон: меню сверху */}
      <header className="topbar">
        <div className="topbar__row">
          <Link href="/" className="brand" aria-label="Arrestov — на главную">
            <Brand />
          </Link>
          <div className="topbar__actions">
            <a className="icon-btn icon-btn--discord" href={DISCORD_URL} target="_blank" rel="noopener noreferrer" aria-label="Discord семьи">
              <DiscordIcon />
            </a>
            {isAdmin && (
              <Link href="/admin" className="icon-btn icon-btn--accent admin-mobile" aria-label="Админка">
                <ShieldCheck size={20} />
              </Link>
            )}
            {user ? (
              <AccountMenu variant="compact" nick={user.nick} role={user.role} level={level} />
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
          {isAdmin && (
            <Link href="/admin" className="btn btn--accent btn--block admin-mobile">
              <ShieldCheck size={18} /> Админка
            </Link>
          )}
          <a className="btn btn--discord btn--block" href={DISCORD_URL} target="_blank" rel="noopener noreferrer">
            <DiscordIcon /> Discord
          </a>
          {user ? (
            <AccountMenu variant="card" nick={user.nick} role={user.role} level={level} />
          ) : (
            <Link href="/login" className="btn btn--accent btn--block">
              <LogIn size={18} /> Войти
            </Link>
          )}
        </div>
      </aside>

      {isAdmin && <AdminHotkey />}

      <main className="main" id="main">
        {children}
      </main>
      <footer className="footer">Неофициальный сайт семьи. Не связан с Majestic RP и Rockstar Games.</footer>
    </div>
  );
}
