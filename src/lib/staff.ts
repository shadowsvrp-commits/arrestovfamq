import { atLeast, type Role } from './roles';

/** Уровни админки сайта. 0 — обычный участник. */
export const STAFF_LEVELS = [7, 6, 5, 4, 3, 2, 1] as const;
export type StaffLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const STAFF_LABEL: Record<number, string> = {
  7: 'Management',
  6: 'Head Admin',
  5: 'Deputy Head Admin',
  4: 'Senior Admin',
  3: 'Admin',
  2: 'Moderator',
  1: 'Helper',
  0: '',
};

export const isStaffLevel = (x: unknown): x is StaffLevel => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 7;

/**
 * Кто что может. Действие над другим аккаунтом разрешено, только если его уровень ниже твоего.
 *
 * 1 Helper            — админка, сбор, список аккаунтов
 * 2 Moderator         — + удаление дел и роликов, доступ к публикации видео
 * 3 Admin             — + блокировки, роли в семье до Senior, редактирование древа
 * 4 Senior Admin      — + роли до Curator, сброс паролей, законы
 * 5 Deputy Head Admin — + любые роли в семье, назначение админов ниже себя, чистка ЧС
 * 6 Head Admin        — + настройки сайта: лаунчер и почта для кодов
 * 7 Management        — всё: назначает любой уровень (включая Management) и меняет свою роль в семье.
 *                       Других Management трогать не может никто — только через базу.
 */
export const PERM = {
  panel: 1,
  event: 1,
  deleteContent: 2,
  videoAccess: 2,
  ban: 3,
  familyRoles: 3,
  tree: 3,
  resetPassword: 4,
  laws: 4,
  staffAssign: 5,
  blacklistModerate: 5,
  settings: 6,
} as const;
export type Perm = keyof typeof PERM;

export const can = (level: number, perm: Perm) => level >= PERM[perm];

/** Самая высокая роль в семье, которую уровень может выдать. */
export function maxFamilyRole(level: number): Role | null {
  if (level >= 5) return 'boss';
  if (level >= 4) return 'curator';
  if (level >= 3) return 'senior';
  return null;
}

export function mayGiveRole(level: number, role: Role): boolean {
  const top = maxFamilyRole(level);
  return top !== null && atLeast(top, role);
}

/** Самый высокий уровень админки, который можно назначить другому. */
export function maxAssignableStaff(level: number): number {
  if (level >= 7) return 7;
  if (level >= 5) return level - 1;
  return 0;
}

/** Можно ли трогать аккаунт с уровнем target. */
export const outranks = (level: number, target: number) => level > target;

/** ЧС семьи: вносят и правят Boss и Deputy Boss (роль в семье), а также Management. */
export const mayBlacklistAdd = (role: Role, level: number) => atLeast(role, 'deputy_boss') || level >= 7;

/** Удалять записи ЧС: те же люди плюс админы с уровня Deputy Head Admin (чистка ошибочных записей). */
export const mayBlacklistDelete = (role: Role, level: number) => mayBlacklistAdd(role, level) || can(level, 'blacklistModerate');
