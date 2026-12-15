import type { Metadata } from 'next';
import { LawsTabs } from '@/components/laws/LawsTabs';
import { OgpComposer } from '@/components/laws/OgpComposer';
import { requireMember } from '@/lib/guard';
import { getLawRefs } from '@/lib/laws';
import { pickLawServer } from '@/lib/laws-server';

export const metadata: Metadata = { title: 'Постановления ОГП' };

const todayMsk = () =>
  new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());

export default async function OgpPage({ searchParams }: { searchParams: Promise<{ s?: string | string[] }> }) {
  await requireMember('/laws/ogp');
  const server = await pickLawServer((await searchParams).s);
  const refs = await getLawRefs(server);
  return (
    <div className="page">
      <div className="page-head">
        <h1 className="h-page">Постановления</h1>
      </div>
      <LawsTabs active="ogp" server={server} />
      <OgpComposer refs={refs} today={todayMsk()} server={server} />
    </div>
  );
}
