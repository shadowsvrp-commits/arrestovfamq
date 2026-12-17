import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DmChat } from '@/components/shader/Dm';
import { requireMember } from '@/lib/guard';
import { canDm, dmMessages, markRead, peerByNick, peerRead, threadId } from '@/lib/shader/dm';

type Params = Promise<{ nick: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { nick } = await params;
  return { title: `${decodeURIComponent(nick)} — личные сообщения` };
}

export default async function DmPage({ params }: { params: Params }) {
  const { nick: raw } = await params;
  const nick = decodeURIComponent(raw);
  const me = await requireMember(`/shader/dm/${encodeURIComponent(nick)}`);
  const peer = /^[A-Za-z0-9_]{3,24}$/.test(nick) ? await peerByNick(nick) : null;
  if (!peer || peer.id === me.id) notFound();
  const thread = await threadId(me.id, peer.id);
  if (!thread && !(await canDm(me.id, peer.id))) {
    return (
      <div className="dm-blank">
        <h2>Написать {peer.nick} нельзя</h2>
        <p className="sh-muted">Личные сообщения доступны тем, с кем у вас есть общий сервер.</p>
      </div>
    );
  }
  const messages = thread ? await dmMessages(thread) : [];
  const top = messages.at(-1)?.id ?? 0;
  if (thread && top) await markRead(thread, me.id, top);
  return (
    <DmChat
      key={peer.id}
      me={{ id: me.id, nick: me.nick, avatar: me.avatar }}
      peer={peer}
      initial={messages}
      initialRead={thread ? await peerRead(thread, me.id) : 0}
    />
  );
}
