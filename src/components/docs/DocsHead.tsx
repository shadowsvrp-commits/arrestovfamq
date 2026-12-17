import { ArrowLeftRight, FilePlus2, Library } from 'lucide-react';
import Link from 'next/link';

/** Шапка раздела «Документы»: выбранный сервер Majestic и переключатель «Новый документ / Реестр». */
export function DocsHead({ server, active }: { server: string; active: 'new' | 'registry' }) {
  const q = `?s=${encodeURIComponent(server)}`;
  return (
    <>
      <div className="page-head docs-head">
        <div>
          <p className="docs-head__kicker">Сервер Majestic</p>
          <h1 className="h-page">{server}</h1>
        </div>
        <Link href="/laws/ogp" className="btn btn--ghost btn--sm">
          <ArrowLeftRight size={16} aria-hidden="true" /> Сменить сервер
        </Link>
      </div>
      <nav className="subtabs" aria-label="Документы">
        <Link href={`/laws/ogp${q}`} aria-current={active === 'new' ? 'page' : undefined}>
          <FilePlus2 size={18} aria-hidden="true" /> Новый документ
        </Link>
        <Link href={`/laws/ogp/registry${q}`} aria-current={active === 'registry' ? 'page' : undefined}>
          <Library size={18} aria-hidden="true" /> Реестр сервера
        </Link>
      </nav>
    </>
  );
}

/** Первый шаг: выбор сервера. У каждого сервера свой реестр (а позже — свои шаблоны). */
export function ServerPick({ servers, last }: { servers: readonly string[]; last: string | null }) {
  return (
    <ul className="srvpick" aria-label="Сервер Majestic">
      {servers.map((s) => (
        <li key={s}>
          <Link href={`/laws/ogp?s=${encodeURIComponent(s)}`} className="srvpick__item" data-last={s === last ? '' : undefined}>
            <span className="srvpick__mark" aria-hidden="true">{s.charAt(0)}</span>
            <span className="srvpick__name">{s}</span>
            {s === last && <span className="srvpick__last">последний</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}
