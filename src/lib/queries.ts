import 'server-only';
import { db } from './db';
import { fmtDayTime, fmtLong } from './format';
import { isRole, ROLES, type Role } from './roles';
import { can } from './staff';
import { maskEmail } from './email';
import { imageUrl } from './storage';
import { isFrame, type Frame, type Person, type TreeNode } from './types';

const role = (r: unknown): Role => (isRole(r) ? r : 'newbie');

// ───────── Состав ─────────

export async function getTree(): Promise<TreeNode[]> {
  const rows = await db()<{
    id: number; nick: string; role: string; title: string | null; note: string | null; user_id: number | null;
    parent_id: number | null; position: number; avatar_path: string | null; frame: string | null;
  }[]>`
    select t.id, coalesce(u.nick, t.nick) as nick, t.role, t.title, t.note, t.user_id, t.parent_id, t.position,
           u.avatar_path, u.frame
    from tree_nodes t
    left join users u on u.id = t.user_id
    order by t.position, t.id`;
  const byId = new Map<number, TreeNode>();
  for (const r of rows) {
    byId.set(r.id, {
      id: r.id, nick: r.nick, role: role(r.role), title: r.title, note: r.note, userId: r.user_id,
      avatar: r.avatar_path ? imageUrl(r.avatar_path) : null, frame: isFrame(r.frame) ? r.frame : 'silver',
      parentId: r.parent_id, position: r.position, children: [],
    });
  }
  const roots: TreeNode[] = [];
  for (const node of byId.values()) {
    const parent = node.parentId !== null ? byId.get(node.parentId) : undefined;
    (parent ? parent.children : roots).push(node);
  }
  return roots;
}

// ───────── Админка ─────────

export async function getCounts() {
  const [r] = await db()<{ accounts: number; members: number; servers: number; documents: number }[]>`
    select (select count(*)::int from users) as accounts,
           (select count(*)::int from tree_nodes) as members,
           (select count(*)::int from sh_servers) as servers,
           (select count(*)::int from documents) as documents`;
  return r ?? { accounts: 0, members: 0, servers: 0, documents: 0 };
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

export type Profile = Person & {
  staffLevel: number;
  frame: Frame;
  gameName: string | null;
  staticId: string | null;
  mainServer: string | null;
  discord: string | null;
  bio: string | null;
  joined: string;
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
    bio: string | null; created_at: Date; title: string | null; discord_username: string | null; discord_name: string | null;
  }[]>`
    select u.id, u.nick, u.role, u.staff_level, u.avatar_path, u.frame, u.game_name, u.static_id, u.main_server,
           u.discord, u.bio, u.created_at, u.discord_username, u.discord_name,
           (select t.title from tree_nodes t where t.user_id = u.id order by t.id limit 1) as title
    from users u
    where ${where} and u.banned_at is null`;
  if (!r) return null;
  return {
    id: r.id, nick: r.nick, role: role(r.role), staffLevel: r.staff_level,
    avatar: r.avatar_path ? imageUrl(r.avatar_path) : null, frame: isFrame(r.frame) ? r.frame : 'silver',
    gameName: r.game_name, staticId: r.static_id, mainServer: r.main_server, discord: r.discord, bio: r.bio,
    joined: fmtLong(r.created_at), title: r.title,
    discordLinked: r.discord_username ? { username: r.discord_username, name: r.discord_name } : null,
  };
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
  server: string | null;
  section: string | null;
  executed: { at: string; by: string | null; note: string | null } | null;
};

export async function getDocument(code: string): Promise<RegistryDoc | null> {
  const [r] = await db()<{
    code: string; title: string; tpl: string; style: string; data: unknown; signature: string | null;
    author_id: number | null; nick: string | null; created_at: Date; revoked_at: Date | null;
    server: string | null; section: string | null; executed_at: Date | null; executed_note: string | null; ex_nick: string | null;
  }[]>`
    select d.code, d.title, d.tpl, d.style, d.data, d.signature, d.author_id, u.nick, d.created_at, d.revoked_at,
           d.server, d.section, d.executed_at, d.executed_note, x.nick as ex_nick
    from documents d left join users u on u.id = d.author_id left join users x on x.id = d.executed_by
    where d.code = ${code}`;
  if (!r) return null;
  return {
    code: r.code, title: r.title, tpl: r.tpl, style: r.style, data: r.data, signature: r.signature,
    authorId: r.author_id === null ? null : Number(r.author_id), authorNick: r.nick,
    created: fmtDayTime(r.created_at), revoked: r.revoked_at ? fmtDayTime(r.revoked_at) : null,
    server: r.server, section: r.section,
    executed: r.executed_at ? { at: fmtDayTime(r.executed_at), by: r.ex_nick, note: r.executed_note } : null,
  };
}

export type RegistryRow = { code: string; title: string; created: string; author: string | null; status: 'active' | 'executed' | 'revoked'; section: string };

/** Реестр сервера: документы раздела (или всех разделов), новые сверху, и сколько их в каждом разделе. */
export async function getRegistry(server: string, section: string | null, q: string): Promise<{ rows: RegistryRow[]; counts: Record<string, number> }> {
  const like = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  const [rows, counts] = await Promise.all([
    db()<{ code: string; title: string; created_at: Date; nick: string | null; revoked_at: Date | null; executed_at: Date | null; section: string }[]>`
      select d.code, d.title, d.created_at, u.nick, d.revoked_at, d.executed_at, d.section
      from documents d left join users u on u.id = d.author_id
      where d.server = ${server}
        ${section ? db()`and d.section = ${section}` : db()``}
        ${like ? db()`and (d.title ilike ${like} or d.code ilike ${like} or u.nick ilike ${like})` : db()``}
      order by d.created_at desc
      limit 100`,
    db()<{ section: string; n: number }[]>`select section, count(*)::int as n from documents where server = ${server} group by section`,
  ]);
  return {
    rows: rows.map((r) => ({
      code: r.code, title: r.title, created: fmtDayTime(r.created_at), author: r.nick, section: r.section,
      status: r.revoked_at ? 'revoked' : r.executed_at ? 'executed' : 'active',
    })),
    counts: Object.fromEntries(counts.map((c) => [c.section, c.n])),
  };
}

export type MyDoc = { code: string; title: string; created: string; revoked: boolean; executed: boolean; server: string | null; data: unknown; signature: string | null };

export async function getMyDocuments(userId: number): Promise<MyDoc[]> {
  const rows = await db()<{ code: string; title: string; created_at: Date; revoked_at: Date | null; executed_at: Date | null; server: string | null; data: unknown; signature: string | null }[]>`
    select code, title, created_at, revoked_at, executed_at, server, data, signature
    from documents where author_id = ${userId}
    order by created_at desc
    limit 30`;
  return rows.map((r) => ({
    code: r.code, title: r.title, created: fmtDayTime(r.created_at), revoked: !!r.revoked_at, executed: !!r.executed_at,
    server: r.server, data: r.data, signature: r.signature,
  }));
}

// ───────── Администрация (уровни админки сайта) ─────────

export type StaffPerson = { id: number; nick: string; level: number; avatar: string | null; frame: Frame };

export async function getAdmins(): Promise<StaffPerson[]> {
  const rows = await db()<{ id: number; nick: string; staff_level: number; avatar_path: string | null; frame: string | null }[]>`
    select id, nick, staff_level, avatar_path, frame from users
    where staff_level > 0 and banned_at is null
    order by staff_level desc, lower(nick)`;
  return rows.map((r) => ({
    id: Number(r.id), nick: r.nick, level: r.staff_level,
    avatar: r.avatar_path ? imageUrl(r.avatar_path) : null, frame: isFrame(r.frame) ? r.frame : 'silver',
  }));
}
