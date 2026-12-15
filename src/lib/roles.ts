export const ROLES = ['admin', 'boss', 'deputy_boss', 'curator', 'high', 'senior', 'arrestov', 'newbie'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Admin',
  boss: 'Boss',
  deputy_boss: 'Deputy Boss',
  curator: 'Curator',
  high: 'High',
  senior: 'Senior',
  arrestov: 'Arrestov',
  newbie: 'Newbie',
};

/** Роли, которые бывают в древе состава. */
export const TREE_ROLES = ['boss', 'deputy_boss', 'curator', 'high', 'senior'] as const;
export type TreeRole = (typeof TREE_ROLES)[number];

export function isRole(x: unknown): x is Role {
  return typeof x === 'string' && (ROLES as readonly string[]).includes(x);
}

export function isTreeRole(x: unknown): x is TreeRole {
  return typeof x === 'string' && (TREE_ROLES as readonly string[]).includes(x);
}

/** true, если роль `role` не ниже `min` (Admin — самая высокая). */
export function atLeast(role: Role, min: Role): boolean {
  return ROLES.indexOf(role) <= ROLES.indexOf(min);
}

export const canArrest = (role: Role) => atLeast(role, 'senior');
