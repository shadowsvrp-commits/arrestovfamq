import { ShieldCheck } from 'lucide-react';
import { STAFF_LABEL } from '@/lib/staff';

/** Значок уровня админки (Helper … Management). Для обычных участников ничего не рисуем. */
export function StaffBadge({ level }: { level: number }) {
  if (!level) return null;
  return (
    <span className="staff-badge" data-staff={level} title={`Админка сайта, уровень ${level}`}>
      <ShieldCheck size={13} aria-hidden="true" />
      {STAFF_LABEL[level]}
    </span>
  );
}
