import 'server-only';
import { db } from './db';
import { caseNo, fmtDayTime, fmtLong, fmtTime, mskDay } from './format';
import { isRole, ROLES, type Role } from './roles';
import { can } from './staff';
import { maskEmail } from './email';
import { imageUrl } from './storage';
import { isFrame, type ArrestItem, type Frame, type ChatMessage, type EventInfo, type Person, type Stats, type TreeNode, type VideoItem } from './types';
import { embedUrl, thumbUrl, type Platform, type VideoKind } from './video';
import { levelInfo } from './xp';

/** Сбор считается открытым ещё 3 часа после начала. */
export const EVENT_OPEN_MS = 3 * 3600_000;

const role = (r: unknown): Role => (isRole(r) ? r : 'newbie');

// ───────── Сбор ─────────

export async function getCurrentEvent(viewerId: number | null): Promise<EventInfo | null> {
  const [ev] = await db()<{ id: number; title: string; starts_at: Date }[]>`
    select id, title, starts_at from events order by id desc limit 1`;
  if (!ev) return null;
  const rows = await db()<{ id: number; nick: string; role: string; avatar_path: string | null; frame: string }[]>`
    select u.id, u.nick, u.role, u.avatar_path, u.frame
    from event_attendees ea join users u on u.id = ea.user_id
    where ea.event_id = ${ev.id}
    order by ea.created_at`;
  const attendees: Person[] = rows.map((r) => ({
    id: r.id, nick: r.nick, role: role(r.role), avatar: r.avatar_path ? imageUrl(r.avatar_path) : null, frame: r.frame,
  }));
  return {
    id: ev.id,
    title: ev.title,
    startsAt: ev.starts_at.toISOString(),
    whenLabel: fmtLong(ev.starts_at),
    open: ev.starts_at.getTime() + EVENT_OPEN_MS > Date.now(),
    attendees,
    imGoing: viewerId !== null && attendees.some((a) => a.id === viewerId),
  };
}

// ───────── Аресты ─────────

export async function getArrests(limit: number, viewerId: number | null) {
  const rows = await db()<{
    id: number; server: string; static_id: string; suspect_name: string | null; reason: string | null;
    image_path: string; created_at: Date;
    officer_nick: string | null; officer_role: string | null; respects: number; mine: boolean;
  }[]>`
    select a.id, a.server, a.static_id, a.suspect_name, a.reason, a.image_path, a.created_at,
           u.nick as officer_nick, u.role as officer_role,
           (select count(*)::int from arrest_respects r where r.arrest_id = a.id) as respects,
           exists (select 1 from arrest_respects r where r.arrest_id = a.id and r.user_id = ${viewerId ?? 0}) as mine
    from arrests a
    left join users u on u.id = a.officer_id
    where a.deleted_at is null
    order by a.id desc
    limit ${limit + 1}`;
  const items: ArrestItem[] = rows.slice(0, limit).map((r) => ({
    id: r.id,
    caseNo: caseNo(r.id),
    server: r.server,
    staticId: r.static_id,
    suspect: r.suspect_name,
    reason: r.reason,
    imageUrl: imageUrl(r.image_path),
    at: r.created_at.toISOString(),
    timeLabel: fmtDayTime(r.created_at),
    officerNick: r.officer_nick,
    officerRole: r.officer_role ? role(r.officer_role) : null,
    respects: r.respects,
    mine: r.mine,
  }));
  return { items, hasMore: rows.length > limit };
}

export async function getArrestCount(): Promise<number> {
  const [r] = await db()<{ n: number }[]>`select count(*)::int as n from arrests where deleted_at is null`;
  return r?.n ?? 0;
}

/** Ориентировочный номер следующего дела — для превью карточки. */
export async function getNextCaseNo(): Promise<string> {
  const [r] = await db()<{ last: number | null }[]>`
    select pg_sequence_last_value(pg_get_serial_sequence('arrests', 'id')::regclass) as last`;
  return caseNo((r?.last ?? 0) + 1);
}

// ───────── Статистика и топ ─────────

export async function getStats(userId: number): Promise<Stats> {
  const [r] = await db()<Stats[]>`
    select arrests, videos, events, xp from user_stats where user_id = ${userId}`;
  return r ?? { arrests: 0, videos: 0, events: 0, xp: 0 };
}

export type BoardRow = Person & Stats & { level: number };

export async function getLeaderboard(): Promise<BoardRow[]> {
  const rows = await db()<(Stats & { id: number; nick: string; role: string; avatar_path: string | null; frame: string })[]>`
    select u.id, u.nick, u.role, u.avatar_path, u.frame, s.arrests, s.videos, s.events, s.xp
    from users u join user_stats s on s.user_id = u.id
    order by s.xp desc, s.arrests desc, lower(u.nick)
    limit 100`;
  return rows.map(({ avatar_path, ...r }) => ({
    ...r, role: role(r.role), avatar: avatar_path ? imageUrl(avatar_path) : null, level: levelInfo(r.xp).level,
  }));
}

// ───────── Состав ─────────

export async function getTree(): Promise<TreeNode[]> {
  const rows = await db()<{
    id: number; nick: string; role: string; title: string | null; note: string | null; user_id: number | null;
    parent_id: number | null; position: number; xp: number | null; avatar_path: string | null; frame: string | null;
  }[]>`
    select t.id, coalesce(u.nick, t.nick) as nick, t.role, t.title, t.note, t.user_id, t.parent_id, t.position,
           s.xp, u.avatar_path, u.frame
    from tree_nodes t
    left join users u on u.id = t.user_id
    left join user_stats s on s.user_id = u.id
    order by t.position, t.id`;
  const byId = new Map<number, TreeNode>();
  for (const r of rows) {
    byId.set(r.id, {
      id: r.id, nick: r.nick, role: role(r.role), title: r.title, note: r.note, userId: r.user_id,
      avatar: r.avatar_path ? imageUrl(r.avatar_path) : null, frame: isFrame(r.frame) ? r.frame : 'silver',
      parentId: r.parent_id, position: r.position,
      level: r.xp === null ? null : levelInfo(r.xp).level, children: [],
    });
  }
  const roots: TreeNode[] = [];
  for (const node of byId.values()) {
    const parent = node.parentId !== null ? byId.get(node.parentId) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  return roots;
}

// ───────── Чат ─────────

type MsgRow = {
  id: number; body: string; created_at: Date; user_id: number | null; nick: string | null; role: string | null;
  avatar_path: string | null; frame: string | null; edited_at: Date | null; deleted_at: Date | null;
  reply_to: number | null; r_body: string | null; r_nick: string | null; r_deleted: boolean | null;
  changed_at?: Date | null;
};

const snippet = (s: string) => (s.length > 140 ? `${s.slice(0, 140).trimEnd()}…` : s);

const toMessage = (r: MsgRow): ChatMessage => ({
  id: r.id,
  body: r.deleted_at ? '' : r.body,
  time: fmtTime(r.created_at),
  at: r.created_at.getTime(),
  day: mskDay(r.created_at),
  userId: r.user_id,
  nick: r.nick ?? 'Удалённый аккаунт',
  role: r.role ? role(r.role) : null,
  avatar: r.avatar_path ? imageUrl(r.avatar_path) : null,
  frame: r.frame,
  replyTo: r.reply_to ? { id: r.reply_to, nick: r.r_nick ?? 'Удалённый аккаунт', body: r.r_deleted ? '' : snippet(r.r_body ?? '') } : null,
  edited: !!r.edited_at,
  deleted: !!r.deleted_at,
});

/** Сообщения с авторами и тем, на что ответили. where — готовый фрагмент запроса. */
function selectMessages(where: ReturnType<ReturnType<typeof db>>, order: 'asc' | 'desc', limit: number) {
  return db()<MsgRow[]>`
    select m.id, m.body, m.created_at, m.user_id, u.nick, u.role, u.avatar_path, u.frame, m.edited_at, m.deleted_at,
           m.changed_at, m.reply_to, r.body as r_body, ru.nick as r_nick, (r.deleted_at is not null) as r_deleted
    from messages m
    left join users u on u.id = m.user_id
    left join messages r on r.id = m.reply_to
    left join users ru on ru.id = r.user_id
    where ${where}
    order by m.id ${order === 'asc' ? db()`asc` : db()`desc`}
    limit ${limit}`;
}

export async function getRecentMessages(limit = 60): Promise<ChatMessage[]> {
  const rows = await selectMessages(db()`true`, 'desc', limit);
  return rows.reverse().map(toMessage);
}

/** Сообщения раньше указанного — «Показать раньше». */
export async function getMessagesBefore(beforeId: number, limit = 60): Promise<ChatMessage[]> {
  const rows = await selectMessages(db()`m.id < ${beforeId}`, 'desc', limit);
  return rows.reverse().map(toMessage);
}

export async function getMessagesAfter(afterId: number): Promise<ChatMessage[]> {
  const rows = await selectMessages(db()`m.id > ${afterId}`, 'asc', 100);
  return rows.map(toMessage);
}

/** Сообщения, которые изменили или удалили после since (только уже показанные, id ≤ upTo). */
export async function getMessagesChanged(since: Date, upTo: number): Promise<{ items: ChatMessage[]; last: Date | null }> {
  const rows = await db()<MsgRow[]>`
    select m.id, m.body, m.created_at, m.user_id, u.nick, u.role, u.avatar_path, u.frame, m.edited_at, m.deleted_at,
           m.changed_at, m.reply_to, r.body as r_body, ru.nick as r_nick, (r.deleted_at is not null) as r_deleted
    from messages m
    left join users u on u.id = m.user_id
    left join messages r on r.id = m.reply_to
    left join users ru on ru.id = r.user_id
    where m.changed_at > ${since} and m.id <= ${upTo}
    order by m.changed_at asc
    limit 100`;
  return { items: rows.map(toMessage), last: rows.at(-1)?.changed_at ?? null };
}

/** Непрочитанные в чате (за неделю, не больше 99) и есть ли среди них обращение ко мне. */
export async function getChatUnread(me: { id: number; nick: string }): Promise<{ n: number; ping: boolean }> {
  const [row] = await db()<{ n: number; ping: boolean | null }[]>`
    with mark as (select coalesce((select last_id from chat_reads where user_id = ${me.id}), 0) as last_id)
    select count(*)::int as n,
           bool_or(m.body ~* ${'@' + me.nick + '(?![A-Za-z0-9_])'} or r.user_id = ${me.id}) as ping
    from (
      select id, body, reply_to from messages
      where id > (select last_id from mark) and deleted_at is null and user_id is distinct from ${me.id}
        and created_at > now() - interval '7 days'
      order by id desc limit 99
    ) m
    left join messages r on r.id = m.reply_to`;
  return { n: row?.n ?? 0, ping: !!row?.ping };
}

/** Ники участников для подсказки @упоминаний. */
export async function getMemberNicks(): Promise<string[]> {
  const rows = await db()<{ nick: string }[]>`
    select nick from users where banned_at is null order by lower(nick) limit 2000`;
  return rows.map((r) => r.nick);
}

// ───────── Видео ─────────

export async function getVideos(viewer: { id: number; staffLevel: number }): Promise<VideoItem[]> {
  const rows = await db()<{
    id: number; title: string; url: string; platform: Platform; kind: VideoKind;
    external_id: string | null; user_id: number | null; nick: string | null;
  }[]>`
    select v.id, v.title, v.url, v.platform, v.kind, v.external_id, v.user_id, u.nick
    from videos v left join users u on u.id = v.user_id
    order by v.id desc limit 300`;
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    url: r.url,
    platform: r.platform,
    kind: r.kind,
    embed: embedUrl(r.platform, r.external_id),
    thumb: thumbUrl(r.platform, r.external_id),
    authorNick: r.nick,
    canDelete: can(viewer.staffLevel, 'deleteContent') || r.user_id === viewer.id,
  }));
}

// ───────── Админка ─────────

export async function getCounts() {
  const [r] = await db()<{ accounts: number; members: number; videos: number; arrests: number }[]>`
    select (select count(*)::int from users) as accounts,
           (select count(*)::int from tree_nodes) as members,
           (select count(*)::int from videos) as videos,
           (select count(*)::int from arrests where deleted_at is null) as arrests`;
  return r ?? { accounts: 0, members: 0, videos: 0, arrests: 0 };
}

export type AccountRow = Person & {
  staffLevel: number;
  canPublishVideo: boolean;
  createdLabel: string;
  email: string;
  emailVerified: boolean;
  banned: boolean;
  banReason: string | null;
  discord: string | null;
};

/** Список аккаунтов для админки. Почту полностью видят Head Admin и выше, остальные — частично. */
export async function getAccounts(viewerLevel: number): Promise<AccountRow[]> {
  const rows = await db()<{
    id: number; nick: string; role: string; staff_level: number; can_publish_video: boolean; created_at: Date;
    email: string | null; email_verified_at: Date | null; banned_at: Date | null; ban_reason: string | null; avatar_path: string | null;
    discord_username: string | null;
  }[]>`
    select id, nick, role, staff_level, can_publish_video, created_at, email, email_verified_at, banned_at, ban_reason, avatar_path,
           discord_username
    from users
    order by banned_at is not null, staff_level desc, array_position(${ROLES as unknown as string[]}::text[], role), lower(nick)`;
  return rows.map((r) => ({
    id: r.id, nick: r.nick, role: role(r.role), staffLevel: r.staff_level, canPublishVideo: r.can_publish_video,
    createdLabel: fmtDayTime(r.created_at),
    email: viewerLevel >= 6 ? (r.email ?? '') : maskEmail(r.email),
    emailVerified: r.email_verified_at !== null,
    banned: r.banned_at !== null, banReason: r.ban_reason,
    avatar: r.avatar_path ? imageUrl(r.avatar_path) : null,
    discord: r.discord_username,
  }));
}

/** Аккаунты для привязки к древу. */
export async function getAccountChoices(): Promise<{ id: number; nick: string; role: Role }[]> {
  const rows = await db()<{ id: number; nick: string; role: string }[]>`
    select id, nick, role from users where banned_at is null order by lower(nick)`;
  return rows.map((r) => ({ id: r.id, nick: r.nick, role: role(r.role) }));
}

// ───────── Профиль ─────────

export type Profile = Person & Stats & {
  staffLevel: number;
  frame: Frame;
  gameName: string | null;
  staticId: string | null;
  mainServer: string | null;
  discord: string | null;
  bio: string | null;
  joined: string;
  level: number;
  /** Должность в «Составе», если человек привязан к ветке. */
  title: string | null;
  /** Привязанный Discord (подтверждён через вход в Discord). */
  discordLinked: { username: string; name: string | null } | null;
};

/** Профиль по нику (без учёта регистра) или по id. Забаненных не показываем. */
export async function getProfile(by: { nick: string } | { id: number }): Promise<Profile | null> {
  const where = 'nick' in by ? db()`lower(u.nick) = lower(${by.nick})` : db()`u.id = ${by.id}`;
  const [r] = await db()<{
    id: number; nick: string; role: string; staff_level: number; avatar_path: string | null; frame: string;
    game_name: string | null; static_id: string | null; main_server: string | null; discord: string | null;
    bio: string | null; created_at: Date; arrests: number | null; videos: number | null; events: number | null;
    xp: number | null; title: string | null; discord_username: string | null; discord_name: string | null;
  }[]>`
    select u.id, u.nick, u.role, u.staff_level, u.avatar_path, u.frame, u.game_name, u.static_id, u.main_server,
           u.discord, u.bio, u.created_at, s.arrests, s.videos, s.events, s.xp, u.discord_username, u.discord_name,
           (select t.title from tree_nodes t where t.user_id = u.id order by t.id limit 1) as title
    from users u left join user_stats s on s.user_id = u.id
    where ${where} and u.banned_at is null`;
  if (!r) return null;
  const xp = r.xp ?? 0;
  return {
    id: r.id, nick: r.nick, role: role(r.role), staffLevel: r.staff_level,
    avatar: r.avatar_path ? imageUrl(r.avatar_path) : null, frame: isFrame(r.frame) ? r.frame : 'silver',
    gameName: r.game_name, staticId: r.static_id, mainServer: r.main_server, discord: r.discord, bio: r.bio,
    joined: fmtLong(r.created_at), arrests: r.arrests ?? 0, videos: r.videos ?? 0, events: r.events ?? 0, xp,
    level: levelInfo(xp).level, title: r.title,
    discordLinked: r.discord_username ? { username: r.discord_username, name: r.discord_name } : null,
  };
}

// ───────── Чёрный список ─────────

export type BlacklistEntry = {
  id: number;
  server: string;
  name: string;
  staticId: string | null;
  reason: string;
  proofUrl: string | null;
  addedBy: string | null;
  addedById: number | null;
  date: string;
};

/** Записи ЧС одного сервера или всех сразу (server = null). */
export async function getBlacklist(server: string | null): Promise<BlacklistEntry[]> {
  const rows = await db()<{
    id: number; server: string; name: string; static_id: string | null; reason: string; proof_url: string | null;
    added_by: number | null; nick: string | null; created_at: Date;
  }[]>`
    select b.id, b.server, b.name, b.static_id, b.reason, b.proof_url, b.added_by, u.nick, b.created_at
    from blacklist b left join users u on u.id = b.added_by
    where ${server === null ? db()`true` : db()`b.server = ${server}`}
    order by b.id desc
    limit 2000`;
  return rows.map((r) => ({
    id: r.id, server: r.server, name: r.name, staticId: r.static_id, reason: r.reason, proofUrl: r.proof_url,
    addedBy: r.nick, addedById: r.added_by, date: fmtDayTime(r.created_at),
  }));
}

export async function getBlacklistCounts(): Promise<Record<string, number>> {
  const rows = await db()<{ server: string; n: number }[]>`select server, count(*)::int as n from blacklist group by server`;
  return Object.fromEntries(rows.map((r) => [r.server, r.n]));
}

// ───────── Реестр документов ─────────

export type RegistryDoc = {
  code: string;
  title: string;
  tpl: string;
  style: string;
  data: unknown;
  signature: string | null;
  authorId: number | null;
  authorNick: string | null;
  created: string;
  revoked: string | null;
};

export async function getDocument(code: string): Promise<RegistryDoc | null> {
  const [r] = await db()<{
    code: string; title: string; tpl: string; style: string; data: unknown; signature: string | null;
    author_id: number | null; nick: string | null; created_at: Date; revoked_at: Date | null;
  }[]>`
    select d.code, d.title, d.tpl, d.style, d.data, d.signature, d.author_id, u.nick, d.created_at, d.revoked_at
    from documents d left join users u on u.id = d.author_id
    where d.code = ${code}`;
  if (!r) return null;
  return {
    code: r.code, title: r.title, tpl: r.tpl, style: r.style, data: r.data, signature: r.signature,
    authorId: r.author_id === null ? null : Number(r.author_id), authorNick: r.nick,
    created: fmtDayTime(r.created_at), revoked: r.revoked_at ? fmtDayTime(r.revoked_at) : null,
  };
}

export type MyDoc = { code: string; title: string; created: string; revoked: boolean; data: unknown; signature: string | null };

export async function getMyDocuments(userId: number): Promise<MyDoc[]> {
  const rows = await db()<{ code: string; title: string; created_at: Date; revoked_at: Date | null; data: unknown; signature: string | null }[]>`
    select code, title, created_at, revoked_at, data, signature
    from documents where author_id = ${userId}
    order by created_at desc
    limit 30`;
  return rows.map((r) => ({ code: r.code, title: r.title, created: fmtDayTime(r.created_at), revoked: !!r.revoked_at, data: r.data, signature: r.signature }));
}
