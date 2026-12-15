import type { Metadata } from 'next';
import { DocComposer } from '@/components/docs/DocComposer';
import { LawsTabs } from '@/components/laws/LawsTabs';
import { docFonts } from '@/lib/doc-fonts';
import { requireMember } from '@/lib/guard';
import { getLawRefs } from '@/lib/laws';
import { pickLawServer } from '@/lib/laws-server';
import { getMyDocuments } from '@/lib/queries';

export const metadata: Metadata = { title: 'Документы' };

const todayMsk = () =>
  new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());

export default async function DocsPage({ searchParams }: { searchParams: Promise<{ s?: string | string[] }> }) {
  const me = await requireMember('/laws/ogp');
  const server = await pickLawServer((await searchParams).s);
  const [refs, mine] = await Promise.all([getLawRefs(server), getMyDocuments(me.id)]);
  return (
    <div className={`page ${docFonts}`}>
      <div className="page-head">
        <h1 className="h-page">Документы</h1>
      </div>
      <LawsTabs active="ogp" server={server} />
      <DocComposer refs={refs} today={todayMsk()} server={server} mine={mine} />
    </div>
  );
}
