import { ChevronDown, LogIn } from 'lucide-react';
import Link from 'next/link';
import { DiscordIcon } from '@/components/BrandIcons';
import { ArrestComposer } from '@/components/home/ArrestComposer';
import { ArrestHistory } from '@/components/home/ArrestHistory';
import { EventCard } from '@/components/home/EventCard';
import { PoliceTape } from '@/components/PoliceTape';
import { getCurrentUser } from '@/lib/auth';
import { DISCORD_URL, SLOGAN } from '@/lib/config';
import { getArrestCount, getArrests, getCurrentEvent, getNextCaseNo } from '@/lib/queries';
import { canArrest } from '@/lib/roles';

const PAGE = 24;

export default async function HomePage({ searchParams }: { searchParams: Promise<{ more?: string }> }) {
  const { more } = await searchParams;
  const limit = Math.min(Math.max(Number(more) || PAGE, PAGE), 480);
  const me = await getCurrentUser();
  const mayArrest = !!me && canArrest(me.role);

  const [arrests, total, event, nextCase] = await Promise.all([
    getArrests(limit, me?.id ?? null),
    getArrestCount(),
    me ? getCurrentEvent(me.id) : Promise.resolve(null),
    mayArrest ? getNextCaseNo() : Promise.resolve(''),
  ]);

  return (
    <div className="page">
      <section className="hero" aria-label="Arrestov">
        <h1 className="sr-only">Семья Arrestov — Majestic RP. {SLOGAN.join(' ')}</h1>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/banner.jpg" alt="ARRESTOV, est. 2021" className="hero__banner" width={1432} height={410} fetchPriority="high" />
        <PoliceTape text={SLOGAN.join(' ')} />
      </section>

      {!me && (
        <div className="guest-cta">
          <a className="btn btn--discord" href={DISCORD_URL} target="_blank" rel="noopener noreferrer">
            <DiscordIcon /> Discord
          </a>
          <Link className="btn btn--accent" href="/login">
            <LogIn size={18} /> Войти
          </Link>
        </div>
      )}

      {me && <EventCard event={event} />}
      {mayArrest && <ArrestComposer nextCaseNo={nextCase} />}

      <section className="page" aria-labelledby="history-title" style={{ gap: 14 }}>
        <div className="page-head">
          <h2 id="history-title" className="h-sec">История арестов</h2>
          <span className="muted" style={{ fontWeight: 800 }}>Дел: {total}</span>
        </div>
        <ArrestHistory items={arrests.items} logged={!!me} isAdmin={me?.role === 'admin'} />
        {arrests.hasMore && (
          <Link href={`/?more=${limit + PAGE}`} scroll={false} className="btn btn--ghost" style={{ alignSelf: 'center' }}>
            <ChevronDown size={18} /> Показать ещё
          </Link>
        )}
      </section>
    </div>
  );
}
