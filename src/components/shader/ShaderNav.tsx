'use client';

import { BookOpenText, FileSignature, House, MessageCircle, Network, Server } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { AppLink } from '../AppLink';

const LINKS = [
  { href: '/shader', label: 'Главная', icon: House, match: (p: string) => p === '/shader' },
  { href: '/shader/s', label: 'Серверы', icon: Server, match: (p: string) => p.startsWith('/shader/s') },
  { href: '/laws/ogp', label: 'Документы', icon: FileSignature, match: (p: string) => p.startsWith('/laws/ogp') },
  { href: '/laws', label: 'Памятка', icon: BookOpenText, match: (p: string) => p === '/laws' },
  { href: '/staff', label: 'Состав', icon: Network, match: (p: string) => p.startsWith('/staff') },
  { href: '/shader/dm', label: 'Сообщения', icon: MessageCircle, match: (p: string) => p.startsWith('/shader/dm') },
];

export function ShaderNav() {
  const path = usePathname();
  // Внутри сервера «Серверы» никуда не уводит: иначе закроется открытый канал (и голос).
  const inServer = /^\/shader\/s\/[^/]+/.test(path);
  return (
    <nav className="sh-nav" aria-label="Разделы SHADER">
      {LINKS.map(({ href, label, icon: Icon, match }) => {
        const active = match(path);
        const to = href === '/shader/s' && inServer ? path : href;
        return (
          <AppLink key={href} href={to} className="sh-nav__link" aria-current={active ? 'page' : undefined} title={label}>
            <Icon size={18} aria-hidden="true" />
            <span>{label}</span>
          </AppLink>
        );
      })}
    </nav>
  );
}
