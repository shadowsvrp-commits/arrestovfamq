import { Pencil } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProfileCard } from '@/components/profile/ProfileCard';
import { requireMember } from '@/lib/guard';
import { getProfile } from '@/lib/queries';

type Params = { params: Promise<{ nick: string }> };

const NICK_RE = /^[A-Za-z0-9_]{3,24}$/;

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { nick } = await params;
  return { title: NICK_RE.test(nick) ? nick : 'Профиль', robots: { index: false } };
}

export default async function UserPage({ params }: Params) {
  const { nick } = await params;
  const me = await requireMember(`/u/${encodeURIComponent(nick)}`);
  if (!NICK_RE.test(nick)) notFound();
  const p = await getProfile({ nick });
  if (!p) notFound();
  const mine = p.id === me.id;

  return (
    <div className="page page--narrow">
      <ProfileCard p={p}>
        {mine && (
          <Link href="/profile" className="btn btn--ghost btn--block">
            <Pencil size={16} /> Редактировать профиль
          </Link>
        )}
      </ProfileCard>
    </div>
  );
}
