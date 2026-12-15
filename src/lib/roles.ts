/** Роли в семье. Права на сайте дают уровни админки (см. staff.ts). */
export const ROLES = ['boss', 'deputy_boss', 'curator', 'high', 'senior', 'arrestov', 'newbie'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  boss: 'Boss',
  deputy_boss: 'Deputy Boss',
  curator: 'Curator',
  high: 'High',
  senior: 'Senior',
  arrestov: 'Arrestov',
  newbie: 'Newbie',
};

/** Роли, которые бывают в древе состава (все). */
export const TREE_ROLES = ROLES;
export type TreeRole = Role;

export function isRole(x: unknown): x is Role {
  return typeof x === 'string' && (ROLES as readonly string[]).includes(x);
}

export const isTreeRole = isRole;

/** true, если роль `role` не ниже `min` (Boss — самая высокая). */
export function atLeast(role: Role, min: Role): boolean {
  return ROLES.indexOf(role) <= ROLES.indexOf(min);
}

export const canArrest = (role: Role) => atLeast(role, 'senior');
