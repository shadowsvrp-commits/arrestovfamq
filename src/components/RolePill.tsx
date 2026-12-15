import { ROLE_LABEL, type Role } from '@/lib/roles';

export function RolePill({ role }: { role: Role }) {
  return (
    <span className="role" data-role={role}>
      {ROLE_LABEL[role]}
    </span>
  );
}
