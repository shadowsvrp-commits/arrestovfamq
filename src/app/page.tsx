import { BookOpenText, FileSignature, Headphones, Network, Server } from 'lucide-react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { encode } from 'uqr';
import { LandingCta } from '@/components/LandingCta';
import { ANDROID_APK_URL, isAndroidApp, isAppUA, phoneOS } from '@/lib/config';
import { siteOrigin } from '@/lib/discord';
import { getLauncherUrl } from '@/lib/settings';
import './landing.css';

const FEATURES = [
  { Icon: Server, title: 'Серверы', text: 'Каналы и роли как в Discord' },
  { Icon: Headphones, title: 'Голос', text: 'Голосовые комнаты без лишних программ' },
  { Icon: FileSignature, title: 'Документы', text: 'Бланки, печати, подписи и проверка по QR' },
  { Icon: BookOpenText, title: 'Памятка', text: 'Законы с быстрым поиском и избранным' },
  { Icon: Network, title: 'Состав', text: 'Структура и должности наглядным древом' },
];

/**
 * Открыто с экрана «Домой» (iPhone мог запомнить эту страницу вместо адреса запуска) — сразу в приложение.
 * Здесь же ловим предложение браузера установить SHADER: оно приходит до того, как страница оживёт.
 */
const BOOT = `(function(){var m=function(q){return matchMedia('(display-mode: '+q+')').matches};
if(m('standalone')||m('fullscreen')||m('minimal-ui')||navigator.standalone===true){document.documentElement.setAttribute('data-leaving','');location.replace('/m');return}
addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.__shBip=e;dispatchEvent(new Event('sh-bip'))})})()`;

/** Сайт в браузере — только описание, «Скачать для Windows» и установка на телефон. Всё остальное — в приложении SHADER. */
export default async function Landing() {
  const ua = (await headers()).get('user-agent') ?? '';
  if (isAppUA(ua) || isAndroidApp(ua)) redirect('/shader');
  const [url, origin] = await Promise.all([getLauncherUrl(), siteOrigin()]);
  const qr = encode(origin, { ecc: 'M', border: 0 }).data;
  return (
    <main className="land">
      <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      <div className="land__bat" aria-hidden="true">
        <img src="/shader/bat-3d-2400.webp" srcSet="/shader/bat-3d-1200.webp 1200w, /shader/bat-3d-2400.webp 2400w" sizes="(max-width: 700px) 160vw, 110vw" alt="" width={2400} height={812} fetchPriority="high" decoding="async" />
      </div>
      <section className="land__hero">
        <h1 className="land__word">SHADER</h1>
        <p className="land__lead">
          Одно приложение для своих: серверы с ролями и голосовыми каналами, документы, памятка по законам и состав.
        </p>
        <LandingCta os={phoneOS(ua)} winUrl={url} apkUrl={ANDROID_APK_URL} qr={qr} host={new URL(origin).host} />
      </section>
      <ul className="land__features" aria-label="Что внутри">
        {FEATURES.map(({ Icon, title, text }) => (
          <li key={title}>
            <Icon size={20} aria-hidden="true" />
            <b>{title}</b>
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <footer className="land__foot">Неофициальный проект. Не связан с Majestic RP и Rockstar Games.</footer>
    </main>
  );
}
