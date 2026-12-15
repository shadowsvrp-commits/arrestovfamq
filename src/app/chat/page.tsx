import type { Metadata } from 'next';
import { ChatRoom } from '@/components/chat/ChatRoom';
import { requireMember } from '@/lib/guard';
import { getLawDocs } from '@/lib/laws';
import { pickLawServer } from '@/lib/laws-server';
import { getMemberNicks, getRecentMessages } from '@/lib/queries';
import { can } from '@/lib/staff';

export const metadata: Metadata = { title: 'Чат' };

const FIRST = 80;

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ say?: string | string[] }> }) {
  const me = await requireMember('/chat');
  const say = (await searchParams).say;
  const draft = (Array.isArray(say) ? say[0] : say)?.slice(0, 300) ?? '';
  const syncedAt = Date.now();
  const [messages, nicks, docs] = await Promise.all([getRecentMessages(FIRST), getMemberNicks(), pickLawServer(undefined).then(getLawDocs)]);
  return (
    <div className="page" style={{ gap: 14 }}>
      <h1 className="h-page">Чат</h1>
      <ChatRoom
        meId={me.id}
        meNick={me.nick}
        canModerate={can(me.staffLevel, 'deleteContent')}
        initial={messages}
        nicks={nicks}
        codes={docs.map((d) => d.code)}
        syncedAt={syncedAt}
        hasOlder={messages.length === FIRST}
        initialDraft={draft}
      />
    </div>
  );
}
