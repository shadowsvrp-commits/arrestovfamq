import { ExternalLink, MailWarning } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { DiscordCard } from '@/components/profile/DiscordCard';
import { EmailCard } from '@/components/profile/EmailCard';
import { ProfileCard } from '@/components/profile/ProfileCard';
import { ProfileEditor } from '@/components/profile/ProfileEditor';
import { SecurityCard } from '@/components/profile/SecurityCard';
import { currentSessionHash, getCurrentUser } from '@/lib/auth';
import { discordReady } from '@/lib/discord';
import { mailReady } from '@/lib/email';
import { needsEmail } from '@/lib/guard';
import { getProfile } from '@/lib/queries';
import { getSecurityOverview } from '@/lib/security';

export const metadata: Metadata = { title: 'Мой профиль', robots: { index: false } };

type Search = Promise<{ discord?: string }>;

export default async function ProfilePage({ searchParams }: { searchParams: Search }) {
  const me = await getCurrentUser();
  if (!me) redirect('/login?next=%2Fprofile');
  const [p, ready, need, dcReady, { discord }, security] = await Promise.all([
    getProfile({ id: me.id }),
    mailReady(),
    needsEmail(me),
    discordReady(),
    searchParams,
    currentSessionHash().then((h) => getSecurityOverview(me.id, h)),
  ]);
  if (!p) redirect('/login?next=%2Fprofile');

  return (
    <div className="page">
      <div className="page-head">
        <h1 className="h-page">Мой профиль</h1>
        {!need && (
          <Link href={`/u/${encodeURIComponent(p.nick)}`} className="btn btn--ghost btn--sm">
            <ExternalLink size={16} /> Как видят другие
          </Link>
        )}
      </div>

      {need && (
        <p className="notice notice--warn" role="alert">
          <MailWarning size={20} aria-hidden="true" />
          <span>
            {me.email
              ? 'Подтвердите почту кодом из письма — после этого откроются все разделы сайта.'
              : 'Привяжите электронную почту — без неё разделы сайта закрыты. Одна почта — один аккаунт.'}
          </span>
        </p>
      )}

      <div className="profile-grid">
        <div className="profile-grid__side">
          <ProfileCard p={p} />
        </div>
        <div className="profile-grid__main">
          <EmailCard email={me.email} verified={me.emailVerified} mailReady={ready} need={need} />
          <SecurityCard data={security} nick={p.nick} />
          <DiscordCard linked={p.discordLinked} ready={dcReady} status={typeof discord === 'string' ? discord : null} />
          <ProfileEditor
            nick={p.nick}
            avatar={p.avatar ?? null}
            frame={p.frame}
            gameName={p.gameName}
            staticId={p.staticId}
            mainServer={p.mainServer}
            discord={p.discord}
            discordLinked={!!p.discordLinked}
            bio={p.bio}
          />
        </div>
      </div>
    </div>
  );
}
