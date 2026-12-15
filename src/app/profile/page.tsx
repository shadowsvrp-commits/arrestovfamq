import { ExternalLink, MailWarning } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { EmailCard } from '@/components/profile/EmailCard';
import { ProfileCard } from '@/components/profile/ProfileCard';
import { ProfileEditor } from '@/components/profile/ProfileEditor';
import { getCurrentUser } from '@/lib/auth';
import { mailReady } from '@/lib/email';
import { needsEmail } from '@/lib/guard';
import { getProfile } from '@/lib/queries';

export const metadata: Metadata = { title: 'Мой профиль', robots: { index: false } };

export default async function ProfilePage() {
  const me = await getCurrentUser();
  if (!me) redirect('/login?next=%2Fprofile');
  const [p, ready, need] = await Promise.all([getProfile({ id: me.id }), mailReady(), needsEmail(me)]);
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
          <ProfileEditor
            nick={p.nick}
            avatar={p.avatar ?? null}
            frame={p.frame}
            gameName={p.gameName}
            staticId={p.staticId}
            mainServer={p.mainServer}
            discord={p.discord}
            bio={p.bio}
          />
        </div>
      </div>
    </div>
  );
}
