import type { Metadata } from 'next';
import { LawBook } from '@/components/laws/LawBook';
import { LawsTabs } from '@/components/laws/LawsTabs';
import { requireMember } from '@/lib/guard';
import { getLawArticles, getLawDocs } from '@/lib/laws';
import { pickLawServer } from '@/lib/laws-server';

export const metadata: Metadata = { title: 'Законы' };

export default async function LawsPage({ searchParams }: { searchParams: Promise<{ s?: string | string[] }> }) {
  await requireMember('/laws');
  const server = await pickLawServer((await searchParams).s);
  const docs = await getLawDocs(server);
  const articles = await getLawArticles(docs);
  return (
    <div className="page">
      <div className="page-head">
        <h1 className="h-page">Законы</h1>
      </div>
      <LawsTabs active="laws" server={server} />
      <LawBook key={server} server={server} docs={docs} articles={articles} />
    </div>
  );
}
