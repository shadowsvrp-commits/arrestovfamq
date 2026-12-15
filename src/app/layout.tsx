import type { Metadata, Viewport } from 'next';
import { Cinzel, Manrope, Oswald } from 'next/font/google';
import { cookies, headers } from 'next/headers';
import { Shell } from '@/components/Shell';
import { getCurrentUser, getSavedAccounts } from '@/lib/auth';
import { LAUNCHER_UA, launcherNeedsReinstall } from '@/lib/config';
import { getStats } from '@/lib/queries';
import { getLauncherUrl } from '@/lib/settings';
import { THEME_COOKIE, themeOf } from '@/lib/theme';
import { levelInfo } from '@/lib/xp';
import './globals.css';

const oswald = Oswald({ subsets: ['latin', 'cyrillic'], weight: ['500', '700'], variable: '--font-oswald', display: 'swap' });
// Надпись ARRESTOV — как на баннере: классические заглавные с разрядкой (только латиница)
const cinzel = Cinzel({ subsets: ['latin'], weight: ['700'], variable: '--font-cinzel', display: 'swap' });
const manrope = Manrope({ subsets: ['latin', 'cyrillic'], weight: ['400', '600', '700', '800'], variable: '--font-manrope', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Arrestov famq — семья Majestic RP', template: '%s · Arrestov famq' },
  description: 'Много шумишь? Долго сидишь.',
  applicationName: 'Arrestov famq',
  appleWebApp: { capable: true, title: 'Arrestov famq', statusBarStyle: 'black-translucent' },
  robots: { index: true, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#08080A',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const level = user ? levelInfo((await getStats(user.id)).xp).level : null;
  const saved = user ? await getSavedAccounts() : [];
  const ua = (await headers()).get('user-agent') ?? '';
  const inLauncher = ua.includes(LAUNCHER_UA);
  const oldLauncher = inLauncher && launcherNeedsReinstall(ua);
  const launcherUrl = !inLauncher || oldLauncher ? await getLauncherUrl() : '';
  const theme = themeOf((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang="ru" className={`${oswald.variable} ${manrope.variable} ${cinzel.variable}`} data-launcher={inLauncher || undefined} data-theme={theme}>
      <body>
        <Shell user={user} level={level} saved={saved} launcherUrl={launcherUrl} inLauncher={inLauncher} oldLauncher={oldLauncher}>
          {children}
        </Shell>
      </body>
    </html>
  );
}
