import { BookOpenText, FileSignature } from 'lucide-react';
import Link from 'next/link';

/** Переключатель внутри раздела: законы / документы (постановления ОГП и свои). */
export function LawsTabs({ active, server }: { active: 'laws' | 'ogp'; server: string }) {
  const q = `?s=${encodeURIComponent(server)}`;
  return (
    <nav className="subtabs" aria-label="Раздел">
      <Link href={`/laws${q}`} aria-current={active === 'laws' ? 'page' : undefined}>
        <BookOpenText size={18} aria-hidden="true" /> Законы
      </Link>
      <Link href={`/laws/ogp${q}`} aria-current={active === 'ogp' ? 'page' : undefined}>
        <FileSignature size={18} aria-hidden="true" /> Документы
      </Link>
    </nav>
  );
}
