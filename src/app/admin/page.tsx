import { Clapperboard, FolderOpen, Network, UsersRound } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AccountsPanel } from '@/components/admin/AccountsPanel';
import { EventForm } from '@/components/admin/EventForm';
import { LauncherForm } from '@/components/admin/LauncherForm';
import { TreeEditor } from '@/components/admin/TreeEditor';
import { getCurrentUser } from '@/lib/auth';
import { toMskInput } from '@/lib/format';
import { getAccounts, getCounts, getCurrentEvent, getFlatTree } from '@/lib/queries';
import { getLauncherUrl } from '@/lib/settings';

export const metadata: Metadata = { title: 'Админка', robots: { index: false } };

export default async function AdminPage() {
  const me = await getCurrentUser();
  // Для всех, кроме Admin, страницы как будто нет.
  if (!me || me.role !== 'admin') notFound();

  const [counts, accounts, nodes, event, launcherUrl] = await Promise.all([
    getCounts(),
    getAccounts(),
    getFlatTree(),
    getCurrentEvent(null),
    getLauncherUrl(),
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
        <h1 className="h-page">Админка</h1>
        <span className="small muted" style={{ fontWeight: 700 }}>Ctrl + Alt + A</span>
      </div>
      <div className="counters">
        {tiles.map(({ n, label, Icon }) => (
          <div key={label} className="panel counter">
            <b className="mono">{n}</b>
            <span><Icon size={15} aria-hidden="true" /> {label}</span>
          </div>
        ))}
      </div>
      <EventForm title={event?.title ?? ''} when={defaultWhen.slice(0, 11) + (event ? defaultWhen.slice(11) : '20:00')} exists={!!event} />
      <div className="admin-grid">
        <AccountsPanel accounts={accounts} meId={me.id} />
        <TreeEditor nodes={nodes} />
      </div>
      <LauncherForm url={launcherUrl} />
    </div>
  );
}
