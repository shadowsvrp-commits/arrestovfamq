import type { Metadata, Viewport } from 'next';
import { Manrope, Oswald } from 'next/font/google';
import { headers } from 'next/headers';
import { Shell } from '@/components/Shell';
import { getCurrentUser, getSavedAccounts } from '@/lib/auth';
import { LAUNCHER_UA } from '@/lib/config';
import { getStats } from '@/lib/queries';
import { getLauncherUrl } from '@/lib/settings';
import { levelInfo } from '@/lib/xp';
import './globals.css';

const oswald = Oswald({ subsets: ['latin', 'cyrillic'], weight: ['500', '700'], variable: '--font-oswald', display: 'swap' });
const manrope = Manrope({ subsets: ['latin', 'cyrillic'], weight: ['400', '600', '700', '800'], variable: '--font-manrope', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Arrestov famq — семья Majestic RP', template: '%s · Arrestov famq' },
  description: 'Много шумишь? Долго сидишь.',
  applicationName: 'Arrestov famq',
  appleWebApp: { capable: true, title: 'Arrestov famq', statusBarStyle: 'black-translucent' },
  robots: { index: true, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#0A0B0F',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const level = user ? levelInfo((await getStats(user.id)).xp).level : null;
  const saved = user ? await getSavedAccounts() : [];
  const inLauncher = ((await headers()).get('user-agent') ?? '').includes(LAUNCHER_UA);
  const launcherUrl = inLauncher ? '' : await getLauncherUrl();
  return (
    <html lang="ru" className={`${oswald.variable} ${manrope.variable}`} data-launcher={inLauncher || undefined}>
      <body>
        <Shell user={user} level={level} saved={saved} launcherUrl={launcherUrl} inLauncher={inLauncher}>
          {children}
        </Shell>
      </body>
    </html>
  );
}
