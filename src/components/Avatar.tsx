import type { Role } from '@/lib/roles';

type Props = { nick: string; role?: Role | null; size?: number; src?: string | null; frame?: string | null };

/** Аватар: фото из профиля или первая буква ника. Рамка — цвет, выбранный в профиле. */
export function Avatar({ nick, role, size, src, frame }: Props) {
  return (
    <span
      className={`avatar${src ? ' avatar--img' : ''}`}
      data-role={role ?? undefined}
      data-frame={frame ?? undefined}
      style={size ? ({ '--size': `${size}px` } as React.CSSProperties) : undefined}
      aria-hidden="true"
    >
      {src ? <img src={src} alt="" loading="lazy" decoding="async" /> : nick.slice(0, 1).toUpperCase()}
    </span>
  );
}
