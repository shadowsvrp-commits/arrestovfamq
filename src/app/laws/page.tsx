import type { Metadata } from 'next';
import { LawBook } from '@/components/laws/LawBook';
import { LawsTabs } from '@/components/laws/LawsTabs';
import { requireMember } from '@/lib/guard';
import { getLawArticles, getLawDocs, getLawQuick } from '@/lib/laws';
import { pickLawServer } from '@/lib/laws-server';
import { can } from '@/lib/staff';

export const metadata: Metadata = { title: 'Законы' };

type Search = { s?: string | string[]; a?: string | string[] };

export default async function LawsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const me = await requireMember('/laws');
  const sp = await searchParams;
  const server = await pickLawServer(sp.s);
  const a = Array.isArray(sp.a) ? sp.a[0] : sp.a;
  const open = a && /^[^:]{1,16}:[^:]{1,24}$/.test(a) ? a : undefined;
  const docs = await getLawDocs(server);
  const [articles, quick] = await Promise.all([getLawArticles(docs), getLawQuick(me.id)]);
  return (
    <div className="page">
      <div className="page-head">
        <h1 className="h-page">Законы</h1>
      </div>
      <LawsTabs active="laws" server={server} />
      <LawBook key={server} server={server} docs={docs} articles={articles} quick={quick} canPin={can(me.staffLevel, 'laws')} open={open} />
    </div>
  );
}
