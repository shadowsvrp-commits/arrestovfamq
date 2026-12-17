import { Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { DocsHead } from '@/components/docs/DocsHead';
import { fmtCode, SECTION_KEYS, SECTIONS } from '@/lib/docs';
import { requireMember } from '@/lib/guard';
import { isLawServer } from '@/lib/laws-meta';
import { getRegistry } from '@/lib/queries';

export const metadata: Metadata = { title: 'Реестр документов' };

type SP = Promise<{ s?: string | string[]; sec?: string | string[]; q?: string | string[] }>;
const one = (x: string | string[] | undefined) => (Array.isArray(x) ? x[0] : x) ?? '';

const STATUS = { active: 'Действует', executed: 'Исполнено', revoked: 'Отозван' } as const;

export default async function RegistryPage({ searchParams }: { searchParams: SP }) {
  await requireMember('/laws/ogp');
  const sp = await searchParams;
  const server = one(sp.s);
  if (!isLawServer(server)) redirect('/laws/ogp');
  const secRaw = one(sp.sec);
  const section = (SECTION_KEYS as string[]).includes(secRaw) ? secRaw : null;
  const q = one(sp.q).trim().slice(0, 60);
  const { rows, counts } = await getRegistry(server, section, q);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const href = (sec: string | null) => `/laws/ogp/registry?s=${encodeURIComponent(server)}${sec ? `&sec=${sec}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`;

  return (
    <div className="page">
      <DocsHead server={server} active="registry" />
      <div className="reg">
        <nav className="reg__secs" aria-label="Разделы реестра">
          <Link href={href(null)} aria-current={!section ? 'page' : undefined}>
            Все <b>{total}</b>
          </Link>
          {SECTION_KEYS.map((k) => (
            <Link key={k} href={href(k)} aria-current={section === k ? 'page' : undefined} data-empty={counts[k] ? undefined : ''}>
              {SECTIONS[k]} <b>{counts[k] ?? 0}</b>
            </Link>
          ))}
        </nav>
        <div className="reg__main">
          <form className="reg__search" action="/laws/ogp/registry" role="search">
            <input type="hidden" name="s" value={server} />
            {section && <input type="hidden" name="sec" value={section} />}
            <Search size={16} aria-hidden="true" />
            <input name="q" defaultValue={q} placeholder="Номер, название или автор" maxLength={60} aria-label="Поиск по реестру" />
          </form>
          {rows.length === 0 ? (
            <p className="reg__empty muted">
              {q ? 'Ничего не нашлось.' : section ? `В разделе «${SECTIONS[section as keyof typeof SECTIONS]}» на ${server} пока пусто.` : `В реестре ${server} пока нет документов. Выпустите первый во вкладке «Новый документ».`}
            </p>
          ) : (
            <ul className="reg__list">
              {rows.map((r) => (
                <li key={r.code} data-status={r.status}>
                  <Link href={`/d/${r.code}`} className="reg__item">
                    <span className="reg__title">{r.title}</span>
                    <span className="reg__meta small muted">
                      № {fmtCode(r.code)} · {r.created}
                      {r.author && ` · ${r.author}`}
                      {!section && SECTIONS[r.section as keyof typeof SECTIONS] && ` · ${SECTIONS[r.section as keyof typeof SECTIONS]}`}
                    </span>
                    <span className="reg__status">{STATUS[r.status]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
