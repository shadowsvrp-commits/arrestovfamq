import type { Role } from '@/lib/roles';

export function Avatar({ nick, role, size }: { nick: string; role?: Role | null; size?: number }) {
  return (
    <span
      className="avatar"
      data-role={role ?? undefined}
      style={size ? ({ '--size': `${size}px` } as React.CSSProperties) : undefined}
      aria-hidden="true"
    >
      {nick.slice(0, 1).toUpperCase()}
    </span>
  );
}
