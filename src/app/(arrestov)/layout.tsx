import { cookies, headers } from 'next/headers';
import { Shell } from '@/components/Shell';
import { getCurrentUser, getSavedAccounts } from '@/lib/auth';
import { LAUNCHER_UA, launcherNeedsReinstall } from '@/lib/config';
import { DENSITY_COOKIE, densityOf, FX_COOKIE, fxOf, TEXT_COOKIE, textOf } from '@/lib/prefs';
import { getStats } from '@/lib/queries';
import { getLauncherUrl } from '@/lib/settings';
import { THEME_COOKIE, themeOf } from '@/lib/theme';
import { levelInfo } from '@/lib/xp';

/** Сайт семьи Arrestov: своё меню, лаунчер, Discord. SHADER (/shader) — со своей оболочкой. */
export default async function ArrestovLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const level = user ? levelInfo((await getStats(user.id)).xp).level : null;
  const saved = user ? await getSavedAccounts() : [];
  const ua = (await headers()).get('user-agent') ?? '';
  const inLauncher = ua.includes(LAUNCHER_UA);
  const oldLauncher = inLauncher && launcherNeedsReinstall(ua);
  const launcherUrl = !inLauncher || oldLauncher ? await getLauncherUrl() : '';
  const jar = await cookies();
  const prefs = {
    theme: themeOf(jar.get(THEME_COOKIE)?.value),
    fx: fxOf(jar.get(FX_COOKIE)?.value),
    density: densityOf(jar.get(DENSITY_COOKIE)?.value),
    text: textOf(jar.get(TEXT_COOKIE)?.value),
  };
  return (
    <Shell user={user} level={level} saved={saved} launcherUrl={launcherUrl} inLauncher={inLauncher} oldLauncher={oldLauncher} prefs={prefs}>
      {children}
    </Shell>
  );
}
