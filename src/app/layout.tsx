import type { Metadata, Viewport } from 'next';
import { Manrope, Oswald } from 'next/font/google';
import { Shell } from '@/components/Shell';
import { getCurrentUser } from '@/lib/auth';
import { getStats } from '@/lib/queries';
import { levelInfo } from '@/lib/xp';
import './globals.css';

const oswald = Oswald({ subsets: ['latin', 'cyrillic'], weight: ['500', '700'], variable: '--font-oswald', display: 'swap' });
const manrope = Manrope({ subsets: ['latin', 'cyrillic'], weight: ['400', '600', '700', '800'], variable: '--font-manrope', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Arrestov — семья Majestic RP', template: '%s · Arrestov' },
  description: 'Много шумишь? Долго сидишь.',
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
  return (
    <html lang="ru" className={`${oswald.variable} ${manrope.variable}`}>
      <body>
        <Shell user={user} level={level}>
          {children}
        </Shell>
      </body>
    </html>
  );
}
