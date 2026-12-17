import 'server-only';
import { cache } from 'react';
import type { CurrentUser } from '../auth';
import { db } from '../db';
import { imageUrl } from '../storage';
import { basePerms, channelPerms, has, P, topPosition, type Overwrite, type RoleLite } from './perms';

export type ShRole = RoleLite & { name: string; color: string | null; hoist: boolean; selfAssign: boolean };
export type ShChannel = {
  id: number;
  parentId: number | null;
  kind: 'category' | 'text' | 'voice' | 'roles';
  name: string;
  emoji: string;
  topic: string;
  position: number;
  /** Свои правила канала (без унаследованных). */
  overwrites: Overwrite[];
  /** Правила, которые действуют: свои или категории. */
  synced: boolean;
  perms: number;
};
export type ShServer = { id: number; slug: string; name: string; about: string; ownerId: number | null; logChannelId: number | null; autoJoin: boolean; icon: string | null };
export type ShCtx = {
  server: ShServer;
  roles: ShRole[];
  everyoneId: number;
  meId: number;
  myRoleIds: Set<number>;
  isOwner: boolean;
  base: number;
  top: number;
  timeoutUntil: Date | null;
  /** Все каналы с правами текущего участника (в том числе скрытые — perms без VIEW). */
  channels: ShChannel[];
};
export type ShMember = {
  id: number;
  nick: string;
  avatar: string | null;
  roleIds: number[];
  online: boolean;
  timeoutUntil: string | null;
  /** На сервере с … и в SHADER с … (ISO). */
  joinedAt: string;
  since: string;
};

/** Новые участники попадают на серверы с автовходом (кроме забаненных там). Только роль @everyone. */
export const ensureMember = cache(async (userId: number): Promise<void> => {
  await db()`
    insert into sh_members (server_id, user_id)
    select s.id, ${userId} from sh_servers s
    where s.auto_join and not exists (select 1 from sh_bans b where b.server_id = s.id and b.user_id = ${userId})
    on conflict do nothing`;
});

export const myServers = cache(async (userId: number) => {
  const rows = await db()<{ id: number; slug: string; name: string; icon_path: string | null }[]>`
    select s.id, s.slug, s.name, s.icon_path from sh_servers s
    join sh_members m on m.server_id = s.id and m.user_id = ${userId}
    order by s.auto_join desc, s.id`;
  return rows.map(({ icon_path, ...s }) => ({ ...s, icon: icon_path ? imageUrl(icon_path) : null }));
});

type ServerRow = { id: number; slug: string; name: string; about: string; owner_id: number | null; log_channel_id: number | null; auto_join: boolean; icon_path: string | null };

/** Контекст участника на сервере. null — сервера нет или вы не участник. */
async function loadCtx(server: ServerRow | undefined, me: CurrentUser): Promise<ShCtx | null> {
  if (!server) return null;
  const sql = db();
  const [member] = await sql<{ timeout_until: Date | null }[]>`
    select timeout_until from sh_members where server_id = ${server.id} and user_id = ${me.id}`;
  if (!member) return null;
  const roleRows = await sql<{ id: number; name: string; color: string | null; perms: number; position: number; hoist: boolean; self_assign: boolean; is_everyone: boolean }[]>`
    select id, name, color, perms, position, hoist, self_assign, is_everyone from sh_roles where server_id = ${server.id}
    order by position desc, id`;
  const mine = await sql<{ role_id: number }[]>`
    select role_id from sh_member_roles where server_id = ${server.id} and user_id = ${me.id}`;
  const chRows = await sql<{ id: number; parent_id: number | null; kind: ShChannel['kind']; name: string; emoji: string; topic: string; position: number }[]>`
    select id, parent_id, kind, name, emoji, topic, position from sh_channels where server_id = ${server.id} order by position, id`;
  const ow = await sql<{ channel_id: number; role_id: number; allow: number; deny: number }[]>`
    select o.channel_id, o.role_id, o.allow, o.deny from sh_overwrites o
    join sh_channels c on c.id = o.channel_id where c.server_id = ${server.id}`;

  const roles: ShRole[] = roleRows.map((r) => ({
    id: r.id, name: r.name, color: r.color, perms: Number(r.perms), position: r.position,
    hoist: r.hoist, selfAssign: r.self_assign, isEveryone: r.is_everyone,
  }));
  const everyoneId = roles.find((r) => r.isEveryone)?.id ?? 0;
  const myRoleIds = new Set(mine.map((m) => m.role_id));
  const isOwner = server.owner_id === me.id || me.staffLevel >= 7;
  const base = basePerms(roles, myRoleIds, isOwner);
  const byChannel = new Map<number, Overwrite[]>();
  for (const o of ow) {
    const list = byChannel.get(o.channel_id) ?? [];
    list.push({ roleId: o.role_id, allow: Number(o.allow), deny: Number(o.deny) });
    byChannel.set(o.channel_id, list);
  }
  const channels: ShChannel[] = chRows.map((c) => {
    const own = byChannel.get(c.id) ?? [];
    const synced = own.length === 0 && c.parent_id !== null;
    const effective = synced ? (byChannel.get(c.parent_id!) ?? []) : own;
    return {
      id: c.id, parentId: c.parent_id, kind: c.kind, name: c.name, emoji: c.emoji, topic: c.topic, position: c.position,
      overwrites: own, synced, perms: channelPerms(base, everyoneId, myRoleIds, effective),
    };
  });
  return {
    server: { id: server.id, slug: server.slug, name: server.name, about: server.about, ownerId: server.owner_id, logChannelId: server.log_channel_id, autoJoin: server.auto_join, icon: server.icon_path ? imageUrl(server.icon_path) : null },
    roles, everyoneId, meId: me.id, myRoleIds, isOwner, base,
    top: topPosition(roles, myRoleIds, isOwner),
    timeoutUntil: member.timeout_until && member.timeout_until > new Date() ? member.timeout_until : null,
    channels,
  };
}

export const ctxBySlug = cache(async (slug: string, me: CurrentUser) => {
  const [s] = await db()<ServerRow[]>`select id, slug, name, about, owner_id, log_channel_id, auto_join, icon_path from sh_servers where slug = ${slug}`;
  return loadCtx(s, me);
});

export async function ctxById(serverId: number, me: CurrentUser) {
  const [s] = await db()<ServerRow[]>`select id, slug, name, about, owner_id, log_channel_id, auto_join, icon_path from sh_servers where id = ${serverId}`;
  return loadCtx(s, me);
}

export async function ctxByChannel(channelId: number, me: CurrentUser) {
  const [s] = await db()<ServerRow[]>`
    select s.id, s.slug, s.name, s.about, s.owner_id, s.log_channel_id, s.auto_join, s.icon_path
    from sh_servers s join sh_channels c on c.server_id = s.id where c.id = ${channelId}`;
  const ctx = await loadCtx(s, me);
  const channel = ctx?.channels.find((c) => c.id === channelId);
  return ctx && channel ? { ctx, channel } : null;
}

const canSee = (c: ShChannel) => has(c.perms, P.VIEW);

/** Каналы, которые видит участник: категория видна, если в ней есть видимый канал (или есть право на каналы). */
export function visibleChannels(ctx: ShCtx): ShChannel[] {
  const manage = has(ctx.base, P.MANAGE_CHANNELS);
  const seen = ctx.channels.filter((c) => c.kind !== 'category' && canSee(c));
  const parents = new Set(seen.map((c) => c.parentId));
  return ctx.channels.filter((c) => (c.kind === 'category' ? parents.has(c.id) || (manage && canSee(c)) : canSee(c)));
}

/** Позиция самой высокой роли участника (для иерархии). */
export function memberTop(ctx: ShCtx, roleIds: number[], userId: number): number {
  if (ctx.server.ownerId === userId) return Number.MAX_SAFE_INTEGER;
  let top = 0;
  for (const r of ctx.roles) if (roleIds.includes(r.id) && r.position > top) top = r.position;
  return top;
}

export async function getMembers(serverId: number): Promise<ShMember[]> {
  const rows = await db()<{ id: number; nick: string; avatar_path: string | null; role_ids: number[] | null; online: boolean; timeout_until: Date | null; joined_at: Date; created_at: Date }[]>`
    select u.id, u.nick, u.avatar_path, m.joined_at, u.created_at,
      (select array_agg(mr.role_id) from sh_member_roles mr where mr.server_id = m.server_id and mr.user_id = m.user_id) as role_ids,
      exists (select 1 from sessions s where s.user_id = u.id and s.expires_at > now() and s.last_seen_at > now() - interval '10 minutes') as online,
      m.timeout_until
    from sh_members m join users u on u.id = m.user_id
    where m.server_id = ${serverId} and u.banned_at is null
    order by lower(u.nick)`;
  return rows.map((r) => ({
    id: r.id, nick: r.nick, avatar: r.avatar_path ? imageUrl(r.avatar_path) : null,
    roleIds: (r.role_ids ?? []).map(Number), online: r.online,
    timeoutUntil: r.timeout_until && r.timeout_until > new Date() ? r.timeout_until.toISOString() : null,
    joinedAt: r.joined_at.toISOString(),
    since: r.created_at.toISOString(),
  }));
}

export type ShMessage = {
  id: number;
  channelId: number;
  userId: number | null;
  nick: string;
  avatar: string | null;
  body: string;
  replyTo: { id: number; nick: string; body: string } | null;
  createdAt: string;
  edited: boolean;
  deleted: boolean;
};

type MsgRow = {
  id: number; channel_id: number; user_id: number | null; nick: string | null; avatar_path: string | null; body: string;
  reply_id: number | null; reply_nick: string | null; reply_body: string | null; reply_deleted: boolean | null;
  created_at: Date; edited_at: Date | null; deleted_at: Date | null;
};

const MSG_SELECT = (sql: ReturnType<typeof db>) => sql`
  select m.id, m.channel_id, m.user_id, u.nick, u.avatar_path, m.body, m.created_at, m.edited_at, m.deleted_at, m.changed_at,
    r.id as reply_id, ru.nick as reply_nick, left(r.body, 140) as reply_body, r.deleted_at is not null as reply_deleted
  from sh_messages m
  left join users u on u.id = m.user_id
  left join sh_messages r on r.id = m.reply_to
  left join users ru on ru.id = r.user_id`;

function toMessage(r: MsgRow): ShMessage {
  const deleted = !!r.deleted_at;
  return {
    id: r.id, channelId: r.channel_id, userId: r.user_id, nick: r.user_id ? (r.nick ?? 'Удалённый') : 'SHADER',
    avatar: r.avatar_path ? imageUrl(r.avatar_path) : null,
    body: deleted ? '' : r.body,
    replyTo: r.reply_id ? { id: r.reply_id, nick: r.reply_nick ?? 'SHADER', body: r.reply_deleted ? '' : (r.reply_body ?? '') } : null,
    createdAt: r.created_at.toISOString(), edited: !!r.edited_at, deleted,
  };
}

export async function getMessages(channelId: number, beforeId = 0, limit = 50): Promise<ShMessage[]> {
  const sql = db();
  const rows = await sql<MsgRow[]>`
    ${MSG_SELECT(sql)}
    where m.channel_id = ${channelId} ${beforeId ? sql`and m.id < ${beforeId}` : sql``}
    order by m.id desc limit ${limit}`;
  return rows.reverse().map(toMessage);
}

/** Для потока: новые сообщения во всех видимых каналах сервера. */
export async function streamMessagesAfter(channelIds: number[], afterId: number): Promise<ShMessage[]> {
  if (channelIds.length === 0) return [];
  const sql = db();
  const rows = await sql<MsgRow[]>`${MSG_SELECT(sql)} where m.channel_id = any(${channelIds}) and m.id > ${afterId} order by m.id limit 100`;
  return rows.map(toMessage);
}

export async function streamMessagesChanged(channelIds: number[], since: Date, upToId: number): Promise<{ items: ShMessage[]; last: Date | null }> {
  if (channelIds.length === 0) return { items: [], last: null };
  const sql = db();
  const rows = await sql<(MsgRow & { changed_at: Date })[]>`
    ${MSG_SELECT(sql)}
    where m.channel_id = any(${channelIds}) and m.changed_at > ${since} and m.id <= ${upToId}
    order by m.changed_at limit 100`;
  return { items: rows.map(toMessage), last: rows.length ? rows[rows.length - 1].changed_at : null };
}

export async function getMessage(id: number): Promise<ShMessage | null> {
  const sql = db();
  const [r] = await sql<MsgRow[]>`${MSG_SELECT(sql)} where m.id = ${id}`;
  return r ? toMessage(r) : null;
}

/** Последнее сообщение в каждом канале сервера и где остановился читатель — для точек «непрочитано». */
export async function getUnread(serverId: number, userId: number): Promise<Record<number, boolean>> {
  const rows = await db()<{ id: number; unread: boolean }[]>`
    select c.id, coalesce((select max(m.id) from sh_messages m where m.channel_id = c.id and m.deleted_at is null), 0)
      > coalesce((select r.last_id from sh_reads r where r.channel_id = c.id and r.user_id = ${userId}), 0) as unread
    from sh_channels c where c.server_id = ${serverId} and c.kind = 'text'`;
  return Object.fromEntries(rows.map((r) => [r.id, r.unread]));
}

/** Кто в голосовых каналах сервера (живые — отметились за 30 с). */
export async function getVoice(serverId: number): Promise<{ channelId: number; userId: number; nick: string; avatar: string | null; muted: boolean }[]> {
  const rows = await db()<{ channel_id: number; user_id: number; nick: string; avatar_path: string | null; muted: boolean }[]>`
    select v.channel_id, v.user_id, u.nick, u.avatar_path, v.muted
    from sh_voice v join sh_channels c on c.id = v.channel_id join users u on u.id = v.user_id
    where c.server_id = ${serverId} and v.seen_at > now() - interval '30 seconds'
    order by v.joined_at`;
  return rows.map((r) => ({ channelId: r.channel_id, userId: r.user_id, nick: r.nick, avatar: r.avatar_path ? imageUrl(r.avatar_path) : null, muted: r.muted }));
}

/** Запись в журнал сервера (канал logs). */
export async function serverLog(ctx: ShCtx, text: string): Promise<void> {
  if (!ctx.server.logChannelId) return;
  await db()`insert into sh_messages (channel_id, body) values (${ctx.server.logChannelId}, ${text.slice(0, 2000)})`;
}

export type ShApp = { id: number; slug: string; name: string; tagline: string; about: string; kind: 'web' | 'download' | 'launcher' | 'soon'; url: string; icon: string; position: number; enabled: boolean };

export async function getApps(all = false): Promise<ShApp[]> {
  const sql = db();
  return sql<ShApp[]>`
    select id, slug, name, tagline, about, kind, url, icon, position, enabled from sh_apps
    ${all ? sql`` : sql`where enabled`} order by position, id`;
}

export type ServerCard = { id: number; slug: string; name: string; about: string; icon: string | null; members: number; online: number; voice: number };

/** Серверы участника для главной SHADER: сколько участников, кто в сети, кто в голосовых. */
export async function serverCards(userId: number): Promise<ServerCard[]> {
  const rows = await db()<(Omit<ServerCard, 'icon'> & { icon_path: string | null })[]>`
    select s.id, s.slug, s.name, s.about, s.icon_path,
      (select count(*)::int from sh_members m join users u on u.id = m.user_id where m.server_id = s.id and u.banned_at is null) as members,
      (select count(distinct m.user_id)::int from sh_members m join sessions se on se.user_id = m.user_id
        where m.server_id = s.id and se.expires_at > now() and se.last_seen_at > now() - interval '10 minutes') as online,
      (select count(*)::int from sh_voice v join sh_channels c on c.id = v.channel_id
        where c.server_id = s.id and v.seen_at > now() - interval '30 seconds') as voice
    from sh_servers s join sh_members me on me.server_id = s.id and me.user_id = ${userId}
    order by s.auto_join desc, s.id`;
  return rows.map(({ icon_path, ...s }) => ({ ...s, icon: icon_path ? imageUrl(icon_path) : null }));
}

/** Кто из участников сервера в сети (заходил за 10 минут). */
export async function onlineIds(serverId: number): Promise<number[]> {
  const rows = await db()<{ user_id: number }[]>`
    select distinct m.user_id from sh_members m join sessions s on s.user_id = m.user_id
    where m.server_id = ${serverId} and s.expires_at > now() and s.last_seen_at > now() - interval '10 minutes'`;
  return rows.map((r) => r.user_id).sort((a, b) => a - b);
}
