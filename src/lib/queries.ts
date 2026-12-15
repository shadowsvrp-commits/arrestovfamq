import 'server-only';
import { db } from './db';
import { caseNo, fmtDayTime, fmtLong, fmtTime } from './format';
import { isRole, ROLES, type Role } from './roles';
import { imageUrl } from './storage';
import type { ArrestItem, ChatMessage, EventInfo, Person, Stats, TreeNode, VideoItem } from './types';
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
  const rows = await db()<{ id: number; nick: string; role: string }[]>`
    select u.id, u.nick, u.role
    from event_attendees ea join users u on u.id = ea.user_id
    where ea.event_id = ${ev.id}
    order by ea.created_at`;
  const attendees: Person[] = rows.map((r) => ({ id: r.id, nick: r.nick, role: role(r.role) }));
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
  const rows = await db()<(Stats & { id: number; nick: string; role: string })[]>`
    select u.id, u.nick, u.role, s.arrests, s.videos, s.events, s.xp
    from users u join user_stats s on s.user_id = u.id
    order by s.xp desc, s.arrests desc, lower(u.nick)
    limit 100`;
  return rows.map((r) => ({ ...r, role: role(r.role), level: levelInfo(r.xp).level }));
}

// ───────── Состав ─────────

export async function getTree(): Promise<TreeNode[]> {
  const rows = await db()<{ id: number; nick: string; role: string; parent_id: number | null; position: number; xp: number | null }[]>`
    select t.id, t.nick, t.role, t.parent_id, t.position, s.xp
    from tree_nodes t
    left join users u on lower(u.nick) = lower(t.nick)
    left join user_stats s on s.user_id = u.id
    order by t.position, t.id`;
  const byId = new Map<number, TreeNode>();
  for (const r of rows) {
    byId.set(r.id, {
      id: r.id, nick: r.nick, role: role(r.role), parentId: r.parent_id, position: r.position,
      level: r.xp === null ? null : levelInfo(r.xp).level, children: [],
    });
  }
  const roots: TreeNode[] = [];
  for (const node of byId.values()) {
    const parent = node.parentId !== null ? byId.get(node.parentId) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  const order = (a: TreeNode, b: TreeNode) =>
    ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.position - b.position || a.id - b.id;
  const sortDeep = (list: TreeNode[]) => {
    list.sort(order);
    list.forEach((n) => sortDeep(n.children));
  };
  sortDeep(roots);
  return roots;
}

// ───────── Чат ─────────

type MsgRow = { id: number; body: string; created_at: Date; user_id: number | null; nick: string | null; role: string | null };

const toMessage = (r: MsgRow): ChatMessage => ({
  id: r.id,
  body: r.body,
  time: fmtTime(r.created_at),
  userId: r.user_id,
  nick: r.nick ?? 'Удалённый аккаунт',
  role: r.role ? role(r.role) : null,
});

export async function getRecentMessages(limit = 60): Promise<ChatMessage[]> {
  const rows = await db()<MsgRow[]>`
    select m.id, m.body, m.created_at, m.user_id, u.nick, u.role
    from messages m left join users u on u.id = m.user_id
    order by m.id desc limit ${limit}`;
  return rows.reverse().map(toMessage);
}

export async function getMessagesAfter(afterId: number): Promise<ChatMessage[]> {
  const rows = await db()<MsgRow[]>`
    select m.id, m.body, m.created_at, m.user_id, u.nick, u.role
    from messages m left join users u on u.id = m.user_id
    where m.id > ${afterId}
    order by m.id asc limit 100`;
  return rows.map(toMessage);
}

// ───────── Видео ─────────

export async function getVideos(viewer: { id: number; role: Role }): Promise<VideoItem[]> {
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
    canDelete: viewer.role === 'admin' || r.user_id === viewer.id,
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

export type AccountRow = Person & { canPublishVideo: boolean; createdLabel: string };

export async function getAccounts(): Promise<AccountRow[]> {
  const rows = await db()<{ id: number; nick: string; role: string; can_publish_video: boolean; created_at: Date }[]>`
    select id, nick, role, can_publish_video, created_at
    from users
    order by array_position(${ROLES as unknown as string[]}::text[], role), lower(nick)`;
  return rows.map((r) => ({
    id: r.id, nick: r.nick, role: role(r.role), canPublishVideo: r.can_publish_video,
    createdLabel: fmtDayTime(r.created_at),
  }));
}

export type FlatNode = { id: number; nick: string; role: Role; parentId: number | null; position: number };

export async function getFlatTree(): Promise<FlatNode[]> {
  const rows = await db()<{ id: number; nick: string; role: string; parent_id: number | null; position: number }[]>`
    select id, nick, role, parent_id, position from tree_nodes
    order by array_position(${ROLES as unknown as string[]}::text[], role), position, id`;
  return rows.map((r) => ({ id: r.id, nick: r.nick, role: role(r.role), parentId: r.parent_id, position: r.position }));
}
