'use client';

import { Ban, Clapperboard, House, MessageCircle, Network, Scale, Trophy } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { clearUnread, refreshUnread, useUnread } from './chat/unread-store';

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
  const unread = useUnread();
  const inChat = path.startsWith('/chat');
  useEffect(() => {
    // Ушли из чата — пересчитать; в чате значок не нужен
    if (inChat) clearUnread();
    else if (variant === 'side') void refreshUnread();
  }, [inChat, path, variant]);
  return (
    <nav aria-label="Разделы" className={tabs ? 'tabs' : 'side-nav'}>
      {NAV.map(({ href, label, Icon }) => {
        const active = href === '/' ? path === '/' : path.startsWith(href);
        const badge = href === '/chat' && !inChat && unread.n > 0 ? unread : null;
        return (
          <Link
            key={href}
            href={href}
            className={tabs ? 'tab' : 'side-link'}
            aria-current={active ? 'page' : undefined}
            aria-label={badge ? `${label}: ${badge.ping ? 'вас упомянули, ' : ''}новых ${badge.n}` : undefined}
          >
            {tabs ? (
              <Icon size={22} strokeWidth={2.2} aria-hidden="true" />
            ) : (
              <span className="side-link__tile">
                <Icon size={20} strokeWidth={2.2} aria-hidden="true" />
              </span>
            )}
            <span className={tabs ? undefined : 'side-link__label'}>{label}</span>
            {badge && (
              <span className="nav-badge" data-ping={badge.ping || undefined} aria-hidden="true">
                {badge.n >= 99 ? '99+' : badge.n}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
