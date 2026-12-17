import { FileText, Network, Server, UsersRound } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AccountsPanel } from '@/components/admin/AccountsPanel';
import { BanEmailForm } from '@/components/admin/BanEmailForm';
import { DiscordForm } from '@/components/admin/DiscordForm';
import { LauncherForm } from '@/components/admin/LauncherForm';
import { TurnForm } from '@/components/admin/TurnForm';
import { LawsAdmin } from '@/components/admin/LawsAdmin';
import { MailForm } from '@/components/admin/MailForm';
import { StaffMatrix } from '@/components/admin/StaffMatrix';
import { StaffBadge } from '@/components/StaffBadge';
import { getCurrentUser } from '@/lib/auth';
import { getDiscordSettings, redirectUri, siteOrigin } from '@/lib/discord';
import { getMailSettings, hasAppSecret } from '@/lib/email';
import { fmtDayTime } from '@/lib/format';
import { getAllLawDocs } from '@/lib/laws';
import { getAccounts, getCounts } from '@/lib/queries';
import { getLauncherUrl, getTurn } from '@/lib/settings';
import { can } from '@/lib/staff';

export const metadata: Metadata = { title: 'Админка', robots: { index: false } };

export default async function AdminPage() {
  const me = await getCurrentUser();
  // Для всех без уровня админки страницы как будто нет.
  if (!me || !can(me.staffLevel, 'panel')) notFound();
  const lvl = me.staffLevel;

  const [counts, accounts, launcherUrl, lawDocs, mail, dc, origin, turn] = await Promise.all([
    getCounts(),
    getAccounts(lvl),
    can(lvl, 'settings') ? getLauncherUrl() : '',
    can(lvl, 'laws') ? getAllLawDocs() : [],
    can(lvl, 'settings') ? getMailSettings() : null,
    can(lvl, 'settings') ? getDiscordSettings() : null,
    siteOrigin(),
    can(lvl, 'settings') ? getTurn() : undefined,
  ]);

  const tiles = [
    { n: counts.accounts, label: 'Аккаунтов', Icon: UsersRound },
    { n: counts.members, label: 'В составе', Icon: Network },
    { n: counts.servers, label: 'Серверов', Icon: Server },
    { n: counts.documents, label: 'Документов', Icon: FileText },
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
      <div className="admin-grid">
        <AccountsPanel accounts={accounts} me={{ id: me.id, staffLevel: lvl }} />
        <div className="admin-col">
          {can(lvl, 'ban') && <BanEmailForm />}
          {mail && <MailForm s={mail} secretOk={hasAppSecret()} devMode={!!process.env.MAIL_DEV_DIR} />}
          {dc && <DiscordForm clientId={dc.clientId} hasSecret={dc.hasSecret} redirect={redirectUri(origin)} secretOk={hasAppSecret()} />}
          {can(lvl, 'settings') && <LauncherForm url={launcherUrl} />}
          {turn !== undefined && <TurnForm urls={turn?.urls.join('\n') ?? ''} user={turn?.username ?? ''} hasPass={!!turn?.credential} />}
        </div>
      </div>
      {can(lvl, 'laws') && (
        <LawsAdmin docs={lawDocs.map((d) => ({ id: d.id, server: d.server, code: d.code, name: d.name, n: d.n, updated: fmtDayTime(d.updated_at) }))} />
      )}
    </div>
  );
}
