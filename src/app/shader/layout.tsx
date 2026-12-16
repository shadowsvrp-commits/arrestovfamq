import { ArrowLeft, LogIn } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AccountMenu } from '@/components/AccountMenu';
import { BatMark } from '@/components/shader/Bat';
import { ShaderNav } from '@/components/shader/ShaderNav';
import { cookies, headers } from 'next/headers';
import { SectionLink } from '@/components/SectionLink';
import { LAUNCHER_UA } from '@/lib/config';
import { getCurrentUser, getSavedAccounts } from '@/lib/auth';
import { DENSITY_COOKIE, densityOf, FX_COOKIE, fxOf, TEXT_COOKIE, textOf } from '@/lib/prefs';
import { getStats } from '@/lib/queries';
import { ensureMember } from '@/lib/shader/server';
import { THEME_COOKIE, themeOf } from '@/lib/theme';
import { levelInfo } from '@/lib/xp';
import './shader.css';

export const metadata: Metadata = {
  title: { default: 'SHADER', template: '%s · SHADER' },
  description: 'SHADER — один аккаунт для серверов, голосовых и программ.',
};

/** SHADER: своя оболочка поверх того же аккаунта, что и Arrestov. */
export default async function ShaderLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (user) await ensureMember(user.id);
  const level = user ? levelInfo((await getStats(user.id)).xp).level : null;
  const saved = user ? await getSavedAccounts() : [];
  const jar = await cookies();
  const inLauncher = ((await headers()).get('user-agent') ?? '').includes(LAUNCHER_UA);
  const prefs = {
    theme: themeOf(jar.get(THEME_COOKIE)?.value),
    fx: fxOf(jar.get(FX_COOKIE)?.value),
    density: densityOf(jar.get(DENSITY_COOKIE)?.value),
    text: textOf(jar.get(TEXT_COOKIE)?.value),
  };
  return (
    <div className="sh">
      <header className="sh-top">
        <Link href="/shader" className="sh-brand" aria-label="SHADER — главная">
          <BatMark size={34} />
          <span className="sh-brand__word">SHADER</span>
        </Link>
        <ShaderNav />
        <div className="sh-top__end">
          <SectionLink hard={inLauncher} href="/" className="sh-back" title="Вернуться на сайт семьи">
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Arrestov</span>
          </SectionLink>
          {user ? (
            <AccountMenu key={user.id} prefs={prefs} variant="compact" nick={user.nick} role={user.role} level={level} saved={saved} avatar={user.avatar} frame={user.frame} />
          ) : (
            <Link href="/login?next=%2Fshader" className="btn btn--accent btn--sm">
              <LogIn size={18} /> Войти
            </Link>
          )}
        </div>
      </header>
      <div className="sh-body">{children}</div>
    </div>
  );
}
