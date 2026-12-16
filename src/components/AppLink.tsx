'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useContext } from 'react';

/**
 * Приложение SHADER для Windows держит серверы и остальные разделы в двух видах окна:
 * так голосовой канал не обрывается, пока вы в памятке или документах.
 * Переход между ними — обычной ссылкой: приложение перехватывает его и показывает нужный вид.
 */
const InAppCtx = createContext(false);

export function InAppProvider({ value, children }: { value: boolean; children: React.ReactNode }) {
  return <InAppCtx.Provider value={value}>{children}</InAppCtx.Provider>;
}

export const useInApp = () => useContext(InAppCtx);

/** Раздел адреса, как в приложении: серверы (/shader/s…) и всё остальное. Вход — общий для обоих. */
export function sectionOf(href: string): 'servers' | 'main' | null {
  const path = href.split(/[?#]/)[0] ?? '';
  if (/^\/shader\/s(\/|$)/.test(path)) return 'servers';
  if (path === '/login') return null;
  return 'main';
}

/** true — переход уводит в другой вид приложения. */
export function crossesSection(from: string, to: string): boolean {
  const t = sectionOf(to);
  return !!t && t !== sectionOf(from);
}

type Props = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { href: string; prefetch?: boolean };

/** Ссылка внутри SHADER: в приложении между видами — со сменой страницы, иначе — быстрый переход Next.js. */
export function AppLink({ href, prefetch, children, ...rest }: Props) {
  const inApp = useInApp();
  const path = usePathname();
  if (inApp && crossesSection(path, href)) {
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} prefetch={prefetch} {...rest}>
      {children}
    </Link>
  );
}
