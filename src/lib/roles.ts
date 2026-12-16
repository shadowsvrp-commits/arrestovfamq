/** Роли в составе. Права в SHADER дают уровни админки (см. staff.ts). */
export const ROLES = ['boss', 'deputy_boss', 'curator', 'high', 'senior', 'arrestov', 'newbie'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  boss: 'Boss',
  deputy_boss: 'Deputy Boss',
  curator: 'Curator',
  high: 'High',
  senior: 'Senior',
  arrestov: 'Member', // ключ в базе прежний
  newbie: 'Newbie',
};

export function isRole(x: unknown): x is Role {
  return typeof x === 'string' && (ROLES as readonly string[]).includes(x);
}

/** true, если роль `role` не ниже `min` (Boss — самая высокая). */
export function atLeast(role: Role, min: Role): boolean {
  return ROLES.indexOf(role) <= ROLES.indexOf(min);
}
