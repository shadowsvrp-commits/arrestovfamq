/** Права SHADER как в Discord: битовая маска. Общий файл для сервера и браузера. */
export const P = {
  VIEW: 1,
  SEND: 2,
  MANAGE_MESSAGES: 4,
  CONNECT: 8,
  SPEAK: 16,
  MANAGE_CHANNELS: 32,
  MANAGE_ROLES: 64,
  MODERATE: 128,
  BAN: 256,
  MANAGE_SERVER: 512,
  ADMIN: 1024,
  KICK: 2048,
} as const;
export type PermKey = keyof typeof P;

export const ALL_PERMS = Object.values(P).reduce((a, b) => a | b, 0);

/** Права, которые имеют смысл на канале (переопределения). */
export const CHANNEL_PERMS: PermKey[] = ['VIEW', 'SEND', 'MANAGE_MESSAGES', 'CONNECT', 'SPEAK'];

export const PERM_INFO: { key: PermKey; title: string; hint: string; group: 'Общие' | 'Текст' | 'Голос' | 'Управление' }[] = [
  { key: 'VIEW', title: 'Видеть каналы', hint: 'Видеть канал и читать сообщения в нём', group: 'Общие' },
  { key: 'SEND', title: 'Писать сообщения', hint: 'Отправлять сообщения в текстовых каналах', group: 'Текст' },
  { key: 'MANAGE_MESSAGES', title: 'Управлять сообщениями', hint: 'Удалять чужие сообщения', group: 'Текст' },
  { key: 'CONNECT', title: 'Подключаться', hint: 'Заходить в голосовые каналы', group: 'Голос' },
  { key: 'SPEAK', title: 'Говорить', hint: 'Включать микрофон в голосовом канале', group: 'Голос' },
  { key: 'MANAGE_CHANNELS', title: 'Управлять каналами', hint: 'Создавать, переименовывать, удалять каналы и менять их права', group: 'Управление' },
  { key: 'MANAGE_ROLES', title: 'Управлять ролями', hint: 'Создавать роли ниже своей и выдавать их', group: 'Управление' },
  { key: 'KICK', title: 'Выгонять', hint: 'Убирать с сервера; человек может вернуться', group: 'Управление' },
  { key: 'MODERATE', title: 'Тайм-аут', hint: 'Временно запрещать писать и говорить', group: 'Управление' },
  { key: 'BAN', title: 'Банить', hint: 'Убирать с сервера без возврата', group: 'Управление' },
  { key: 'MANAGE_SERVER', title: 'Управлять сервером', hint: 'Название и описание сервера', group: 'Управление' },
  { key: 'ADMIN', title: 'Администратор', hint: 'Все права и все каналы. Выдавайте осторожно', group: 'Управление' },
];

export const has = (perms: number, bit: number) => (perms & P.ADMIN) !== 0 || (perms & bit) === bit;

export type RoleLite = { id: number; perms: number; position: number; isEveryone: boolean };
export type Overwrite = { roleId: number; allow: number; deny: number };

/** Права на сервере: @everyone + роли участника. Владелец и администратор — всё. */
export function basePerms(roles: RoleLite[], memberRoleIds: Set<number>, isOwner: boolean): number {
  if (isOwner) return ALL_PERMS;
  let p = 0;
  for (const r of roles) if (r.isEveryone || memberRoleIds.has(r.id)) p |= r.perms;
  return p & P.ADMIN ? ALL_PERMS : p;
}

/**
 * Права в канале: сначала правило @everyone, затем все правила ролей участника вместе
 * (запреты, потом разрешения) — как в Discord.
 */
export function channelPerms(base: number, everyoneId: number, memberRoleIds: Set<number>, overwrites: Overwrite[]): number {
  if (base & P.ADMIN) return ALL_PERMS;
  let p = base;
  const ev = overwrites.find((o) => o.roleId === everyoneId);
  if (ev) p = (p & ~ev.deny) | ev.allow;
  let allow = 0;
  let deny = 0;
  for (const o of overwrites) {
    if (o.roleId !== everyoneId && memberRoleIds.has(o.roleId)) {
      allow |= o.allow;
      deny |= o.deny;
    }
  }
  return (p & ~deny) | allow;
}

/** Самая высокая позиция роли участника (у @everyone 0). Владелец — выше всех. */
export function topPosition(roles: RoleLite[], memberRoleIds: Set<number>, isOwner: boolean): number {
  if (isOwner) return Number.MAX_SAFE_INTEGER;
  let top = 0;
  for (const r of roles) if (memberRoleIds.has(r.id) && r.position > top) top = r.position;
  return top;
}

export const MSG_MAX = 2000;
export const ROLE_COLORS = ['#e5484d', '#f76b15', '#f5b041', '#30a46c', '#12a594', '#3e9bff', '#8e7cff', '#d6409f', '#9aa3ad', '#ffffff'];
