import type { Metadata } from 'next';
import { DmShell } from '@/components/shader/Dm';
import { requireMember } from '@/lib/guard';
import { dmContacts, dmThreads } from '@/lib/shader/dm';

export const metadata: Metadata = { title: 'Личные сообщения' };

export default async function DmLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMember('/shader/dm');
  const [threads, contacts] = await Promise.all([dmThreads(me.id), dmContacts(me.id)]);
  return <DmShell threads={threads} contacts={contacts}>{children}</DmShell>;
}
