import { Clock, Download, ExternalLink, MonitorCheck } from 'lucide-react';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { SectionLink } from '@/components/SectionLink';
import { AppIcon } from '@/components/shader/AppIcon';
import { AppsAdmin } from '@/components/shader/AppsAdmin';
import { getCurrentUser } from '@/lib/auth';
import { LAUNCHER_UA } from '@/lib/config';
import { getApps, type ShApp } from '@/lib/shader/server';
import { getLauncherUrl } from '@/lib/settings';
import { can } from '@/lib/staff';

export const metadata: Metadata = { title: 'Программы' };

export default async function AppsPage() {
  const me = await getCurrentUser();
  const inLauncher = ((await headers()).get('user-agent') ?? '').includes(LAUNCHER_UA);
  const admin = !!me && can(me.staffLevel, 'settings');
  const [apps, launcherUrl] = await Promise.all([getApps(admin), getLauncherUrl()]);
  const shown = apps.filter((a) => a.enabled);
  return (
    <div className="sh-page">
      <header className="sh-page__head">
        <p className="sh-kicker">Каталог</p>
        <h1 className="sh-h1">Программы</h1>
        <p className="sh-muted">Всё, что открывается с пропуском SHADER: сайты, приложения и то, что скоро выйдет.</p>
      </header>
      <div className="sh-apps">
        {shown.map((a) => (
          <article key={a.id} className="sh-card sh-app" data-kind={a.kind}>
            <span className="sh-app__icon sh-app__icon--big"><AppIcon icon={a.icon} size={30} /></span>
            <div className="sh-app__body">
              <h2 className="sh-app__name">{a.name}</h2>
              <p className="sh-app__tag">{a.tagline}</p>
              {a.about && <p className="sh-muted sh-app__about">{a.about}</p>}
            </div>
            <div className="sh-app__act"><AppAction app={a} launcherUrl={launcherUrl} inLauncher={inLauncher} /></div>
          </article>
        ))}
      </div>
      {admin && <AppsAdmin apps={apps} />}
    </div>
  );
}

function AppAction({ app, launcherUrl, inLauncher }: { app: ShApp; launcherUrl: string; inLauncher: boolean }) {
  if (app.kind === 'soon') return <span className="btn btn--ghost btn--sm" aria-disabled="true"><Clock size={16} /> Скоро</span>;
  if (app.kind === 'launcher') {
    if (inLauncher) return <span className="sh-chip sh-chip--ok"><MonitorCheck size={15} aria-hidden="true" /> Вы уже в лаунчере</span>;
    if (!launcherUrl) return <span className="btn btn--ghost btn--sm" aria-disabled="true"><Clock size={16} /> Скоро</span>;
    return <a href={launcherUrl} className="btn btn--accent btn--sm launcher-dl" target="_blank" rel="noopener noreferrer"><Download size={16} /> Скачать для Windows</a>;
  }
  if (app.kind === 'download') {
    if (inLauncher) return null;
    return <a href={app.url} className="btn btn--accent btn--sm" target="_blank" rel="noopener noreferrer"><Download size={16} /> Скачать</a>;
  }
  if (app.url.startsWith('/')) {
    // Адрес вне SHADER (например, сайт семьи) в лаунчере открывается его вкладкой.
    const other = !/^\/shader(\/|$|\?)/.test(app.url);
    return <SectionLink hard={inLauncher && other} href={app.url} className="btn btn--accent btn--sm">Открыть</SectionLink>;
  }
  return <a href={app.url} className="btn btn--accent btn--sm" target="_blank" rel="noopener noreferrer"><ExternalLink size={16} /> Открыть</a>;
}
