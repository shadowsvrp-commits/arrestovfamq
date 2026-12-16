import { ShieldAlert } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { BlacklistBoard } from '@/components/blacklist/BlacklistBoard';
import { db } from '@/lib/db';
import { requireMember } from '@/lib/guard';
import { getBlacklist, getBlacklistCounts } from '@/lib/queries';
import { isServer, SERVERS } from '@/lib/servers';
import { mayBlacklistAdd, mayBlacklistDelete } from '@/lib/staff';

export const metadata: Metadata = { title: 'Чёрный список', robots: { index: false } };

type Search = Promise<{ s?: string }>;

export default async function BlacklistPage({ searchParams }: { searchParams: Search }) {
  const me = await requireMember('/blacklist');
  const { s } = await searchParams;
  let server: string | null;
  if (s === 'all') server = null;
  else if (isServer(s)) server = s;
  else {
    // Без выбора — свой сервер из профиля, иначе все сразу.
    const [row] = await db()<{ main_server: string | null }[]>`select main_server from users where id = ${me.id}`;
    server = isServer(row?.main_server) ? row.main_server : null;
  }
  const [entries, counts] = await Promise.all([getBlacklist(server), getBlacklistCounts()]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const canAdd = mayBlacklistAdd(me.role, me.staffLevel);
  const canDelete = mayBlacklistDelete(me.role, me.staffLevel);

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="h-page">Чёрный список</h1>
        <span className="small muted" style={{ fontWeight: 700 }}>
          {canAdd ? 'Вы можете вносить людей в ЧС' : 'Вносят Boss и Deputy Boss'}
        </span>
      </div>
      <p className="notice">
        <ShieldAlert size={20} aria-hidden="true" />
        <span>У каждого сервера свой ЧС. Перед приёмом в семью проверьте имя и статик на своём сервере.</span>
      </p>

      <nav className="server-tabs" aria-label="Сервер">
        <Link href="/blacklist?s=all" className="server-tab" aria-current={server === null ? 'page' : undefined} scroll={false}>
          Все <b>{total}</b>
        </Link>
        {SERVERS.map((name) => (
          <Link
            key={name}
            href={`/blacklist?s=${encodeURIComponent(name)}`}
            className="server-tab"
            aria-current={server === name ? 'page' : undefined}
            data-empty={!counts[name] || undefined}
            scroll={false}
          >
            {name} {counts[name] ? <b>{counts[name]}</b> : null}
          </Link>
        ))}
      </nav>

      <BlacklistBoard key={server ?? 'all'} entries={entries} server={server} canAdd={canAdd} canDelete={canDelete} />
    </div>
  );
}
