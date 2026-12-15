'use client';

import { Ban, Clapperboard, House, MessageCircle, Network, Scale, Trophy } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const NAV = [
  { href: '/', label: 'Главная', Icon: House },
  { href: '/staff', label: 'Состав', Icon: Network },
  { href: '/top', label: 'Топ', Icon: Trophy },
  { href: '/laws', label: 'Законы', Icon: Scale },
  { href: '/blacklist', label: 'ЧС', Icon: Ban },
  { href: '/chat', label: 'Чат', Icon: MessageCircle },
  { href: '/video', label: 'Видео', Icon: Clapperboard },
] as const;

export function NavLinks({ variant }: { variant: 'side' | 'tabs' }) {
  const path = usePathname();
  const tabs = variant === 'tabs';
  return (
    <nav aria-label="Разделы" className={tabs ? 'tabs' : 'side-nav'}>
      {NAV.map(({ href, label, Icon }) => {
        const active = href === '/' ? path === '/' : path.startsWith(href);
        return (
          <Link key={href} href={href} className={tabs ? 'tab' : 'side-link'} aria-current={active ? 'page' : undefined}>
            {tabs ? (
              <Icon size={22} strokeWidth={2.2} aria-hidden="true" />
            ) : (
              <span className="side-link__tile">
                <Icon size={20} strokeWidth={2.2} aria-hidden="true" />
              </span>
            )}
            <span className={tabs ? undefined : 'side-link__label'}>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
