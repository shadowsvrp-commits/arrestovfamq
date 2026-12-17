import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { DocComposer } from '@/components/docs/DocComposer';
import { DocsHead, ServerPick } from '@/components/docs/DocsHead';
import { docFonts } from '@/lib/doc-fonts';
import { requireMember } from '@/lib/guard';
import { getLawRefs } from '@/lib/laws';
import { isLawServer, LAW_SERVERS, LAWS_COOKIE } from '@/lib/laws-meta';
import { getMyDocuments } from '@/lib/queries';

export const metadata: Metadata = { title: 'Документы' };

const todayMsk = () =>
  new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());

export default async function DocsPage({ searchParams }: { searchParams: Promise<{ s?: string | string[] }> }) {
  const me = await requireMember('/laws/ogp');
  const raw = (await searchParams).s;
  const server = Array.isArray(raw) ? raw[0] : raw;

  // Шаг 1: сервер Majestic. Документ уходит в реестр именно этого сервера.
  if (!isLawServer(server)) {
    const saved = (await cookies()).get(LAWS_COOKIE)?.value;
    const last = saved ? decodeURIComponent(saved) : null;
    return (
      <div className="page">
        <div className="page-head">
          <h1 className="h-page">Документы</h1>
          <p className="muted">Выберите сервер Majestic. У каждого сервера свой реестр: выпущенные бумаги сохраняются там по разделам.</p>
        </div>
        <ServerPick servers={LAW_SERVERS} last={isLawServer(last) ? last : null} />
      </div>
    );
  }

  const [refs, mine] = await Promise.all([getLawRefs(server), getMyDocuments(me.id)]);
  return (
    <div className={`page ${docFonts}`}>
      <DocsHead server={server} active="new" />
      <DocComposer refs={refs} today={todayMsk()} server={server} mine={mine} />
    </div>
  );
}
