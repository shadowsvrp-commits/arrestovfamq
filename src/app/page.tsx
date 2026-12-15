import { ChevronDown } from 'lucide-react';
import { cookies, headers } from 'next/headers';
import Link from 'next/link';
import { Hero } from '@/components/hero/Hero';
import { ArrestComposer } from '@/components/home/ArrestComposer';
import { ArrestHistory } from '@/components/home/ArrestHistory';
import { EventCard } from '@/components/home/EventCard';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { LAUNCHER_UA } from '@/lib/config';
import { needsEmail } from '@/lib/guard';
import { getArrestCount, getArrests, getCurrentEvent, getNextCaseNo } from '@/lib/queries';
import { canArrest } from '@/lib/roles';
import { getLauncherUrl } from '@/lib/settings';
import { can } from '@/lib/staff';
import { THEME_COOKIE, themeOf } from '@/lib/theme';

const PAGE = 24;

export default async function HomePage({ searchParams }: { searchParams: Promise<{ more?: string }> }) {
  const { more } = await searchParams;
  const limit = Math.min(Math.max(Number(more) || PAGE, PAGE), 480);
  const me = await getCurrentUser();
  if (me && (await needsEmail(me))) redirect('/profile?need=email');
  const mayArrest = !!me && canArrest(me.role);

  const [arrests, total, event, nextCase, launcherUrl, jar, hdrs] = await Promise.all([
    getArrests(limit, me?.id ?? null),
    getArrestCount(),
    me ? getCurrentEvent(me.id) : Promise.resolve(null),
    mayArrest ? getNextCaseNo() : Promise.resolve(''),
    getLauncherUrl(),
    cookies(),
    headers(),
  ]);
  const theme = themeOf(jar.get(THEME_COOKIE)?.value);
  const inLauncher = (hdrs.get('user-agent') ?? '').includes(LAUNCHER_UA);

  return (
    <div className="page">
      <Hero theme={theme} guest={!me} cases={total} launcherUrl={inLauncher ? '' : launcherUrl} />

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
