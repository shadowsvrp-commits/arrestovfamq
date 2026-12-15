import { ChevronDown, LogIn } from 'lucide-react';
import { Cta } from '@/components/Cta';
import Link from 'next/link';
import { DiscordIcon } from '@/components/BrandIcons';
import { ArrestComposer } from '@/components/home/ArrestComposer';
import { ArrestHistory } from '@/components/home/ArrestHistory';
import { EventCard } from '@/components/home/EventCard';
import { PoliceTape } from '@/components/PoliceTape';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { DISCORD_URL, SLOGAN } from '@/lib/config';
import { needsEmail } from '@/lib/guard';
import { getArrestCount, getArrests, getCurrentEvent, getNextCaseNo } from '@/lib/queries';
import { canArrest } from '@/lib/roles';
import { can } from '@/lib/staff';

const PAGE = 24;

export default async function HomePage({ searchParams }: { searchParams: Promise<{ more?: string }> }) {
  const { more } = await searchParams;
  const limit = Math.min(Math.max(Number(more) || PAGE, PAGE), 480);
  const me = await getCurrentUser();
  if (me && (await needsEmail(me))) redirect('/profile?need=email');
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
        <img
          src="/brand/banner-1280.webp"
          srcSet="/brand/banner-800.webp 800w, /brand/banner-1280.webp 1280w, /brand/banner-1983.webp 1983w"
          sizes="(min-width: 1024px) min(1088px, calc(100vw - 320px)), calc(100vw - 28px)"
          alt="Arrestov Family. Семья. Уважение. Развитие."
          className="hero__banner"
          width={1983}
          height={793}
          fetchPriority="high"
        />
        <PoliceTape text={SLOGAN.join(' ')} />
      </section>

      {!me && (
        <div className="guest-cta">
          <Cta href="/login" icon={<LogIn size={22} />} title="Войти" sub="в аккаунт семьи" />
          <Cta href={DISCORD_URL} external tone="discord" icon={<DiscordIcon />} title="Discord" sub="семьи" />
        </div>
      )}

      {me && <EventCard event={event} />}
      {mayArrest && <ArrestComposer nextCaseNo={nextCase} />}

      <section className="page" aria-labelledby="history-title" style={{ gap: 14 }}>
        <div className="page-head">
          <h2 id="history-title" className="h-sec">История арестов</h2>
          <span className="muted" style={{ fontWeight: 800 }}>Дел: {total}</span>
        </div>
        <ArrestHistory items={arrests.items} logged={!!me} isAdmin={!!me && can(me.staffLevel, 'deleteContent')} />
        {arrests.hasMore && (
          <Link href={`/?more=${limit + PAGE}`} scroll={false} className="btn btn--ghost" style={{ alignSelf: 'center' }}>
            <ChevronDown size={18} /> Показать ещё
          </Link>
        )}
      </section>
    </div>
  );
}
