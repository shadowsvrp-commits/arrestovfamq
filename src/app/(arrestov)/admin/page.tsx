import { Clapperboard, FolderOpen, Network, UsersRound } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AccountsPanel } from '@/components/admin/AccountsPanel';
import { BanEmailForm } from '@/components/admin/BanEmailForm';
import { DiscordForm } from '@/components/admin/DiscordForm';
import { EventForm } from '@/components/admin/EventForm';
import { LauncherForm } from '@/components/admin/LauncherForm';
import { LawsAdmin } from '@/components/admin/LawsAdmin';
import { MailForm } from '@/components/admin/MailForm';
import { StaffMatrix } from '@/components/admin/StaffMatrix';
import { StaffBadge } from '@/components/StaffBadge';
import { getCurrentUser } from '@/lib/auth';
import { getDiscordSettings, redirectUri, siteOrigin } from '@/lib/discord';
import { getMailSettings, hasAppSecret } from '@/lib/email';
import { fmtDayTime, toMskInput } from '@/lib/format';
import { getAllLawDocs } from '@/lib/laws';
import { getAccounts, getCounts, getCurrentEvent } from '@/lib/queries';
import { getLauncherUrl } from '@/lib/settings';
import { can } from '@/lib/staff';

export const metadata: Metadata = { title: 'Админка', robots: { index: false } };

export default async function AdminPage() {
  const me = await getCurrentUser();
  // Для всех без уровня админки страницы как будто нет.
  if (!me || !can(me.staffLevel, 'panel')) notFound();
  const lvl = me.staffLevel;

  const [counts, accounts, event, launcherUrl, lawDocs, mail, dc, origin] = await Promise.all([
    getCounts(),
    getAccounts(lvl),
    getCurrentEvent(null),
    can(lvl, 'settings') ? getLauncherUrl() : '',
    can(lvl, 'laws') ? getAllLawDocs() : [],
    can(lvl, 'settings') ? getMailSettings() : null,
    can(lvl, 'settings') ? getDiscordSettings() : null,
    siteOrigin(),
  ]);
  const defaultWhen = toMskInput(event ? event.startsAt : new Date(Date.now() + 86400_000));

  const tiles = [
    { n: counts.accounts, label: 'Аккаунтов', Icon: UsersRound },
    { n: counts.members, label: 'Участников', Icon: Network },
    { n: counts.videos, label: 'Роликов', Icon: Clapperboard },
    { n: counts.arrests, label: 'Дел', Icon: FolderOpen },
  ];

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1 className="h-page">Админка</h1>
          <p className="admin-who"><StaffBadge level={lvl} /> <span className="small muted">уровень {lvl} из 7 · Ctrl + Alt + A</span></p>
        </div>
        {can(lvl, 'tree') && (
          <Link href="/staff" className="btn btn--ghost btn--sm"><Network size={16} /> Редактировать состав</Link>
        )}
      </div>
      <div className="counters">
        {tiles.map(({ n, label, Icon }) => (
          <div key={label} className="panel counter">
            <b className="mono">{n}</b>
            <span><Icon size={15} aria-hidden="true" /> {label}</span>
          </div>
        ))}
      </div>
      <StaffMatrix myLevel={lvl} />
      <EventForm title={event?.title ?? ''} when={defaultWhen.slice(0, 11) + (event ? defaultWhen.slice(11) : '20:00')} exists={!!event} />
      <div className="admin-grid">
        <AccountsPanel accounts={accounts} me={{ id: me.id, staffLevel: lvl }} />
        <div className="admin-col">
          {can(lvl, 'ban') && <BanEmailForm />}
          {mail && <MailForm s={mail} secretOk={hasAppSecret()} devMode={!!process.env.MAIL_DEV_DIR} />}
          {dc && <DiscordForm clientId={dc.clientId} hasSecret={dc.hasSecret} redirect={redirectUri(origin)} secretOk={hasAppSecret()} />}
          {can(lvl, 'settings') && <LauncherForm url={launcherUrl} />}
        </div>
      </div>
      {can(lvl, 'laws') && (
        <LawsAdmin docs={lawDocs.map((d) => ({ id: d.id, server: d.server, code: d.code, name: d.name, n: d.n, updated: fmtDayTime(d.updated_at) }))} />
      )}
    </div>
  );
}
