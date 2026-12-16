import { notFound } from 'next/navigation';
import { ChannelView } from '@/components/shader/ChannelView';
import { RolesChannel } from '@/components/shader/RolesChannel';
import { VoiceRoom } from '@/components/shader/VoiceRoom';
import { requireMember } from '@/lib/guard';
import { has, P } from '@/lib/shader/perms';
import { ctxBySlug, getMessages } from '@/lib/shader/server';

export default async function ChannelPage({ params }: { params: Promise<{ slug: string; channel: string }> }) {
  const { slug, channel } = await params;
  const me = await requireMember(`/shader/s/${slug}/${channel}`);
  const ctx = await ctxBySlug(slug, me);
  const id = Number(channel);
  const ch = ctx?.channels.find((c) => c.id === id);
  if (!ctx || !ch || ch.kind === 'category' || !has(ch.perms, P.VIEW)) notFound();

  if (ch.kind === 'voice') return <VoiceRoom key={ch.id} channelId={ch.id} />;
  if (ch.kind === 'roles') {
    const roles = ctx.roles.filter((r) => r.selfAssign && !r.isEveryone).map((r) => ({ id: r.id, name: r.name, color: r.color }));
    return <RolesChannel key={ch.id} channelId={ch.id} roles={roles} mine={[...ctx.myRoleIds]} />;
  }
  const messages = await getMessages(ch.id, 0, 50);
  return <ChannelView key={ch.id} channelId={ch.id} initial={messages} hasOlder={messages.length === 50} syncedAt={Date.now()} />;
}
