import { LogIn, MonitorDown, Sparkle } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';
import { DiscordIcon } from '@/components/BrandIcons';
import { PoliceTape } from '@/components/PoliceTape';
import { DISCORD_URL, SLOGAN } from '@/lib/config';
import { getDiscordCounts } from '@/lib/discord-counts';
import { plural } from '@/lib/format';
import type { ThemeId } from '@/lib/theme';
import { HeroScene } from './HeroScene';
import { InviteChip } from './InviteChip';

const nf = new Intl.NumberFormat('ru-RU');

type Props = {
  theme: ThemeId;
  guest: boolean;
  cases: number;
  /** Ссылка на установщик лаунчера; пустая — кнопки нет. */
  launcherUrl: string;
};

/** Шапка главной: хромовая надпись, счётчики, Discord и 3D-сцена с логотипом. */
export function Hero({ theme, guest, cases, launcherUrl }: Props) {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className={`hero3d${guest ? '' : ' hero3d--compact'}`}>
        <HeroScene initialTheme={theme} />
        <div className="hero3d__focus" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-384.webp" srcSet="/brand/logo-384.webp 384w, /brand/logo-768.webp 768w" sizes="240px" alt="" width={384} height={384} fetchPriority="high" />
        </div>
        <div className="hero3d__content">
          <p className="hero3d__eyebrow">
            <Sparkle size={13} fill="currentColor" strokeWidth={0} aria-hidden="true" /> Семья · Majestic RP
          </p>
          <h1 id="hero-title" className="hero3d__title">
            Arrestov
            <span className="hero3d__sub">famq</span>
          </h1>
          <p className="hero3d__slogan">
            {SLOGAN[0]} <b>{SLOGAN[1]}</b>
          </p>
          <ul className="hero3d__stats" aria-label="Семья в цифрах">
            <Suspense fallback={null}>
              <DiscordStats />
            </Suspense>
            {cases > 0 && (
              <li className="stat-pill">
                <b>{nf.format(cases)}</b> {plural(cases, ['дело', 'дела', 'дел'])} в истории
              </li>
            )}
          </ul>
          <div className="hero3d__actions">
            {guest && (
              <Link href="/login" className="btn btn--accent">
                <LogIn size={18} /> Войти
              </Link>
            )}
            <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer" className="btn btn--discord">
              <DiscordIcon size={18} /> Открыть Discord
            </a>
            {launcherUrl && (
              <a href={launcherUrl} target="_blank" rel="noopener noreferrer" className="btn btn--glass launcher-dl">
                <MonitorDown size={18} /> Лаунчер
              </a>
            )}
          </div>
          <InviteChip url={DISCORD_URL} />
        </div>
      </div>
      <PoliceTape text={SLOGAN.join(' ')} />
    </section>
  );
}

async function DiscordStats() {
  const c = await getDiscordCounts();
  if (!c) return null;
  return (
    <>
      <li className="stat-pill">
        <span className="live-dot" aria-hidden="true" />
        <b>{nf.format(c.online)}</b> в сети
      </li>
      <li className="stat-pill">
        <b>{nf.format(c.members)}</b> {plural(c.members, ['участник', 'участника', 'участников'])} в Discord
      </li>
    </>
  );
}
