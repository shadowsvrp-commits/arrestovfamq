import { Download, LogIn, MonitorDown, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies, headers } from 'next/headers';
import { AccountMenu } from '@/components/AccountMenu';
import { AdminHotkey } from '@/components/AdminHotkey';
import { AppLink, InAppProvider } from '@/components/AppLink';
import { BatMark } from '@/components/shader/Bat';
import { ShaderNav } from '@/components/shader/ShaderNav';
import { getCurrentUser, getSavedAccounts } from '@/lib/auth';
import { appHasViews, appNeedsReinstall } from '@/lib/config';
import { DENSITY_COOKIE, densityOf, FX_COOKIE, fxOf, TEXT_COOKIE, textOf } from '@/lib/prefs';
import { getLauncherUrl } from '@/lib/settings';
import { ensureMember } from '@/lib/shader/server';
import { can } from '@/lib/staff';
import { THEME_COOKIE, themeOf } from '@/lib/theme';
import './app.css';

export const metadata: Metadata = {
  title: { default: 'SHADER', template: '%s · SHADER' },
  description: 'SHADER — один аккаунт для серверов, голосовых и программ.',
  robots: { index: false, follow: false },
};

/** Приложение SHADER: серверы и голос, документы, памятка, состав — одна оболочка и один аккаунт. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (user) await ensureMember(user.id);
  const saved = user ? await getSavedAccounts() : [];
  const ua = (await headers()).get('user-agent') ?? '';
  const views = appHasViews(ua);
  const reinstall = appNeedsReinstall(ua);
  const downloadUrl = reinstall ? await getLauncherUrl() : '';
  const staff = !!user && can(user.staffLevel, 'panel');
  const jar = await cookies();
  const prefs = {
    theme: themeOf(jar.get(THEME_COOKIE)?.value),
    fx: fxOf(jar.get(FX_COOKIE)?.value),
    density: densityOf(jar.get(DENSITY_COOKIE)?.value),
    text: textOf(jar.get(TEXT_COOKIE)?.value),
  };
  return (
    <InAppProvider value={views}>
      {/* В приложении SHADER для Windows своя панель с логотипом — второй логотип в шапке сайта не нужен. */}
      <div className="sh" data-app={views ? 'desktop' : undefined}>
        <header className="sh-top">
          <AppLink href="/shader" className="sh-brand" aria-label="SHADER — главная">
            <BatMark size={34} />
            <span className="sh-brand__word">SHADER</span>
          </AppLink>
          <ShaderNav />
          <div className="sh-top__end">
            {staff && (
              <AppLink href="/admin" className="sh-iconbtn" title="Админка (Ctrl + Alt + A)" aria-label="Админка">
                <ShieldCheck size={19} aria-hidden="true" />
              </AppLink>
            )}
            {user ? (
              <AccountMenu key={user.id} prefs={prefs} variant="compact" nick={user.nick} role={user.role} saved={saved} avatar={user.avatar} frame={user.frame} />
            ) : (
              <Link href="/login" className="btn btn--accent btn--sm">
                <LogIn size={18} /> Войти
              </Link>
            )}
          </div>
        </header>
        {staff && <AdminHotkey />}
        {reinstall && downloadUrl && (
          <div className="notice sh-reinstall" role="status">
            <MonitorDown size={20} aria-hidden="true" />
            <span>
              Вышла новая версия SHADER — она <b>обновляется сама</b>. Скачайте установщик один раз и поставьте поверх старой.
            </span>
            <a href={downloadUrl} target="_blank" rel="noopener noreferrer" className="btn btn--accent btn--sm">
              <Download size={18} /> Скачать
            </a>
          </div>
        )}
        <div className="sh-body">{children}</div>
      </div>
    </InAppProvider>
  );
}
