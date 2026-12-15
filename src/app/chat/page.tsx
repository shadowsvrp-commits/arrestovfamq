import type { Metadata } from 'next';
import { ChatRoom } from '@/components/chat/ChatRoom';
import { requireMember } from '@/lib/guard';
import { getRecentMessages } from '@/lib/queries';

export const metadata: Metadata = { title: 'Чат' };

export default async function ChatPage() {
  const me = await requireMember('/chat');
  const messages = await getRecentMessages(80);
  return (
    <div className="page" style={{ gap: 14 }}>
      <h1 className="h-page">Чат</h1>
      <ChatRoom meId={me.id} initial={messages} />
    </div>
  );
}
