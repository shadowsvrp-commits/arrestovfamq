import type { Metadata, Viewport } from 'next';
import { Manrope, Oswald, Unbounded } from 'next/font/google';
import { cookies, headers } from 'next/headers';
import { appHasViews, isAppUA } from '@/lib/config';
import { DENSITY_COOKIE, densityOf, FX_COOKIE, fxOf, TEXT_COOKIE, textOf } from '@/lib/prefs';
import { THEME_COOKIE, themeOf } from '@/lib/theme';
import './globals.css';

const oswald = Oswald({ subsets: ['latin', 'cyrillic'], weight: ['500', '700'], variable: '--font-oswald', display: 'swap' });
// Знак и заголовки SHADER
const unbounded = Unbounded({ subsets: ['latin', 'cyrillic'], weight: ['500', '600', '700'], variable: '--font-unbounded', display: 'swap' });
const manrope = Manrope({ subsets: ['latin', 'cyrillic'], weight: ['400', '600', '700', '800'], variable: '--font-manrope', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.SITE_URL || 'https://shaderapp.vercel.app'),
  title: { default: 'SHADER — серверы, голос, документы и памятка', template: '%s · SHADER' },
  description: 'Много шумишь? Долго сидишь.',
  applicationName: 'SHADER',
  appleWebApp: { capable: true, title: 'SHADER', statusBarStyle: 'black-translucent' },
  robots: { index: true, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#060607',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const ua = (await headers()).get('user-agent') ?? '';
  const inApp = isAppUA(ua);
  const jar = await cookies();
  const theme = themeOf(jar.get(THEME_COOKIE)?.value);
  const fx = fxOf(jar.get(FX_COOKIE)?.value);
  const density = densityOf(jar.get(DENSITY_COOKIE)?.value);
  const text = textOf(jar.get(TEXT_COOKIE)?.value);
  return (
    <html
      lang="ru"
      className={`${oswald.variable} ${manrope.variable} ${unbounded.variable}`}
      data-app={inApp || undefined}
      data-app-views={appHasViews(ua) || undefined}
      data-theme={theme}
      data-effects={fx}
      data-density={density}
      data-text={text}
    >
      <body>{children}</body>
    </html>
  );
}
