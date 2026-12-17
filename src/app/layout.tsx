import type { Metadata, Viewport } from 'next';
import { Manrope, Oswald, Unbounded } from 'next/font/google';
import { cookies, headers } from 'next/headers';
import { appHasViews, appMode, isAndroidApp, PHONE_COOKIE } from '@/lib/config';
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
  // На Android клавиатура уменьшает окно — поле ввода чата остаётся видно над ней.
  interactiveWidget: 'resizes-content',
};

/**
 * SHADER с экрана «Домой»: метка приложения общая с браузером (на Android), поэтому во вкладке браузера,
 * а не в окне приложения, страницы приложения уходят на главную сайта. Запуск по /m (ярлык, закладка)
 * в этой вкладке разрешён до её закрытия.
 */
const PHONE_GUARD = `(function(){var d=document.documentElement,m=function(q){return matchMedia('(display-mode: '+q+')').matches};
var s=m('standalone')||m('fullscreen')||m('minimal-ui')||navigator.standalone===true;if(s)d.setAttribute('data-standalone','');
if(location.hash==='#app'){try{sessionStorage.setItem('sh-app','1')}catch(e){}history.replaceState(null,'',location.pathname+location.search)}
var ok=s;try{ok=ok||sessionStorage.getItem('sh-app')==='1'}catch(e){}
if(!ok&&location.pathname!=='/'&&location.pathname.indexOf('/d/')!==0){d.setAttribute('data-leaving','');location.replace('/');return}
if('serviceWorker' in navigator)addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(){})})})()`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const ua = (await headers()).get('user-agent') ?? '';
  const jar = await cookies();
  const mode = appMode(ua, jar.get(PHONE_COOKIE)?.value);
  const theme = themeOf(jar.get(THEME_COOKIE)?.value);
  const fx = fxOf(jar.get(FX_COOKIE)?.value);
  const density = densityOf(jar.get(DENSITY_COOKIE)?.value);
  const text = textOf(jar.get(TEXT_COOKIE)?.value);
  return (
    <html
      lang="ru"
      className={`${oswald.variable} ${manrope.variable} ${unbounded.variable}`}
      data-app={mode ? mode : undefined}
      data-app-views={appHasViews(ua) || undefined}
      data-theme={theme}
      data-effects={fx}
      data-density={density}
      data-text={text}
      // Метку data-standalone ставит скрипт запуска с телефона до того, как страница оживёт.
      suppressHydrationWarning
    >
      {mode === 'phone' && !isAndroidApp(ua) && (
        <head>
          <script dangerouslySetInnerHTML={{ __html: PHONE_GUARD }} />
        </head>
      )}
      <body>{children}</body>
    </html>
  );
}
