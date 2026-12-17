import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ServerApp } from '@/components/shader/ServerApp';
import { db } from '@/lib/db';
import { requireMember } from '@/lib/guard';
import { has, P } from '@/lib/shader/perms';
import { getIceServers } from '@/lib/settings';
import { ctxBySlug, getMembers, getUnread, getVoice, myServers, visibleChannels } from '@/lib/shader/server';

type Params = Promise<{ slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const [s] = await db()<{ name: string }[]>`select name from sh_servers where slug = ${slug}`;
  return { title: s?.name ?? 'Сервер' };
}

export default async function ServerLayout({ children, params }: { children: React.ReactNode; params: Params }) {
  const { slug } = await params;
  const me = await requireMember(`/shader/s/${slug}`);
  const ctx = await ctxBySlug(slug, me);
  if (!ctx) {
    const [ban] = await db()<{ reason: string }[]>`
      select b.reason from sh_bans b join sh_servers s on s.id = b.server_id where s.slug = ${slug} and b.user_id = ${me.id}`;
    if (!ban) notFound();
    return (
      <div className="sh-page">
        <div className="sh-card sh-empty">
          <h1 className="sh-h2">Вы забанены на этом сервере</h1>
          {ban.reason && <p className="sh-muted">Причина: {ban.reason}</p>}
        </div>
      </div>
    );
  }
  const [members, unread, voice, servers, [last], ice] = await Promise.all([
    getMembers(ctx.server.id),
    getUnread(ctx.server.id, me.id),
    getVoice(ctx.server.id),
    myServers(me.id),
    db()<{ id: number }[]>`select coalesce(max(id), 0)::bigint as id from sh_messages`,
    getIceServers(),
  ]);
  const channels = visibleChannels(ctx).map((c) => ({ ...c }));
  const settings = has(ctx.base, P.MANAGE_ROLES) || has(ctx.base, P.MANAGE_CHANNELS) || has(ctx.base, P.MANAGE_SERVER) || has(ctx.base, P.BAN) || has(ctx.base, P.MODERATE) || has(ctx.base, P.KICK);
  return (
    <ServerApp
      server={{ id: ctx.server.id, slug: ctx.server.slug, name: ctx.server.name, about: ctx.server.about, ownerId: ctx.server.ownerId }}
      servers={servers}
      me={{ id: me.id, nick: me.nick, avatar: me.avatar, base: ctx.base, top: ctx.top, isOwner: ctx.isOwner, timeoutUntil: ctx.timeoutUntil?.toISOString() ?? null }}
      roles={ctx.roles}
      everyoneId={ctx.everyoneId}
      channels={channels}
      members={members}
      unread={unread}
      voice={voice}
      canSettings={settings}
      syncedAt={Date.now()}
      startAfter={Number(last?.id ?? 0)}
      ice={ice}
    >
      {children}
    </ServerApp>
  );
}
