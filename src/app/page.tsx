import { BookOpenText, Download, FileSignature, Headphones, Network, Server } from 'lucide-react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { isAppUA } from '@/lib/config';
import { getLauncherUrl } from '@/lib/settings';
import './landing.css';

const FEATURES = [
  { Icon: Server, title: 'Серверы', text: 'Каналы и роли как в Discord' },
  { Icon: Headphones, title: 'Голос', text: 'Голосовые комнаты без лишних программ' },
  { Icon: FileSignature, title: 'Документы', text: 'Бланки, печати, подписи и проверка по QR' },
  { Icon: BookOpenText, title: 'Памятка', text: 'Законы с быстрым поиском и избранным' },
  { Icon: Network, title: 'Состав', text: 'Структура и должности наглядным древом' },
];

/** Сайт в браузере — только описание и «Скачать». Всё остальное — в приложении SHADER. */
export default async function Landing() {
  if (isAppUA((await headers()).get('user-agent') ?? '')) redirect('/shader');
  const url = await getLauncherUrl();
  return (
    <main className="land">
      <div className="land__bat" aria-hidden="true">
        <img src="/shader/bat-3d-2400.webp" srcSet="/shader/bat-3d-1200.webp 1200w, /shader/bat-3d-2400.webp 2400w" sizes="(max-width: 700px) 160vw, 110vw" alt="" width={2400} height={812} fetchPriority="high" decoding="async" />
      </div>
      <section className="land__hero">
        <h1 className="land__word">SHADER</h1>
        <p className="land__lead">
          Одно приложение для своих: серверы с ролями и голосовыми каналами, документы, памятка по законам и состав.
        </p>
        <div className="land__cta">
          {url ? (
            <a className="land__btn" href={url} rel="noopener noreferrer">
              <Download size={20} aria-hidden="true" /> Скачать для Windows
            </a>
          ) : (
            <span className="land__btn land__btn--off" aria-disabled="true">Скоро</span>
          )}
          <p className="land__note">Windows 10 и 11 · бесплатно · обновляется само</p>
        </div>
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
