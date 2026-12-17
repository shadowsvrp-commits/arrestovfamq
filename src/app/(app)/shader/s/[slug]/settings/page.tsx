import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ServerSettings } from '@/components/shader/ServerSettings';
import { db } from '@/lib/db';
import { requireMember } from '@/lib/guard';
import { has, P } from '@/lib/shader/perms';
import { ctxBySlug, getMembers, visibleChannels } from '@/lib/shader/server';

export const metadata: Metadata = { title: 'Настройки сервера' };

export default async function SettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const me = await requireMember(`/shader/s/${slug}/settings`);
  const ctx = await ctxBySlug(slug, me);
  if (!ctx) notFound();
  const can = {
    server: has(ctx.base, P.MANAGE_SERVER),
    roles: has(ctx.base, P.MANAGE_ROLES),
    channels: has(ctx.base, P.MANAGE_CHANNELS),
    moderate: has(ctx.base, P.MODERATE),
    ban: has(ctx.base, P.BAN),
  };
  if (!Object.values(can).some(Boolean)) notFound();
  const [members, bans] = await Promise.all([
    getMembers(ctx.server.id),
    can.ban
      ? db()<{ user_id: number; nick: string; reason: string; by: string | null; created_at: Date }[]>`
          select b.user_id, u.nick, b.reason, bu.nick as by, b.created_at from sh_bans b
          join users u on u.id = b.user_id left join users bu on bu.id = b.by_id
          where b.server_id = ${ctx.server.id} order by b.created_at desc`
      : Promise.resolve([]),
  ]);
  return (
    <ServerSettings
      serverId={ctx.server.id}
      ownerId={ctx.server.ownerId}
      name={ctx.server.name}
      about={ctx.server.about}
      icon={ctx.server.icon}
      can={can}
      base={ctx.base}
      top={ctx.top}
      isOwner={ctx.isOwner}
      meId={me.id}
      roles={ctx.roles}
      channels={visibleChannels(ctx)}
      members={members}
      bans={bans.map((b) => ({ userId: b.user_id, nick: b.nick, reason: b.reason, by: b.by, at: b.created_at.toISOString() }))}
    />
  );
}
