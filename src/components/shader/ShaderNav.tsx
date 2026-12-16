'use client';

import { AppWindow, House, Server } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/shader', label: 'Главная', icon: House, exact: true },
  { href: '/shader/s', label: 'Серверы', icon: Server, exact: false },
  { href: '/shader/apps', label: 'Программы', icon: AppWindow, exact: false },
];

export function ShaderNav() {
  const path = usePathname();
  return (
    <nav className="sh-nav" aria-label="Разделы SHADER">
      {LINKS.map(({ href, label, icon: Icon, exact }) => {
        const active = exact ? path === href : path === href || path.startsWith(href + '/');
        return (
          <Link key={href} href={href} className="sh-nav__link" aria-current={active ? 'page' : undefined}>
            <Icon size={18} aria-hidden="true" />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
