import 'server-only';
import { db } from '../db';
import { imageUrl } from '../storage';

/** Личные сообщения SHADER: переписка двух человек, у которых есть общий сервер. */

export type DmPeer = { id: number; nick: string; avatar: string | null };
export type DmThread = { id: number; peer: DmPeer; last: string; lastFromMe: boolean; lastAt: string; unread: number };
export type DmMessage = { id: number; userId: number; body: string; at: string; edited: boolean; deleted: boolean };

export const DM_PAGE = 60;

const pair = (a: number, b: number) => (a < b ? [a, b] : [b, a]) as [number, number];

/** Можно ли писать: не себе, человек не заблокирован, есть общий сервер SHADER. */
export async function canDm(meId: number, otherId: number): Promise<boolean> {
  if (meId === otherId) return false;
  const [r] = await db()<{ ok: boolean }[]>`
    select exists (
      select 1 from sh_members a join sh_members b on b.server_id = a.server_id
      join users u on u.id = b.user_id
      where a.user_id = ${meId} and b.user_id = ${otherId} and u.banned_at is null
    ) as ok`;
  return !!r?.ok;
}

export async function peerByNick(nick: string): Promise<DmPeer | null> {
  const [u] = await db()<{ id: number; nick: string; avatar_path: string | null }[]>`
    select id, nick, avatar_path from users where lower(nick) = lower(${nick}) and banned_at is null`;
  return u ? { id: u.id, nick: u.nick, avatar: u.avatar_path ? imageUrl(u.avatar_path) : null } : null;
}

export async function threadId(meId: number, otherId: number): Promise<number | null> {
  const [a, b] = pair(meId, otherId);
  const [t] = await db()<{ id: number }[]>`select id from sh_dm_threads where user_a = ${a} and user_b = ${b}`;
  return t ? Number(t.id) : null;
}

export async function ensureThread(meId: number, otherId: number): Promise<number> {
  const [a, b] = pair(meId, otherId);
  const [t] = await db()<{ id: number }[]>`
    insert into sh_dm_threads (user_a, user_b) values (${a}, ${b})
    on conflict (user_a, user_b) do update set user_a = excluded.user_a
    returning id`;
  return Number(t!.id);
}

/** Переписки человека: последние сверху, с непрочитанными. */
export async function dmThreads(meId: number): Promise<DmThread[]> {
  const rows = await db()<{
    id: number; peer_id: number; nick: string; avatar_path: string | null; last_at: Date;
    body: string | null; from_id: number | null; deleted: boolean | null; unread: number;
  }[]>`
    select t.id, u.id as peer_id, u.nick, u.avatar_path, t.last_at,
      m.body, m.user_id as from_id, m.deleted_at is not null as deleted,
      (select count(*)::int from sh_dm_messages x
        where x.thread_id = t.id and x.user_id <> ${meId} and x.deleted_at is null
          and x.id > case when t.user_a = ${meId} then t.a_read else t.b_read end) as unread
    from sh_dm_threads t
    join users u on u.id = case when t.user_a = ${meId} then t.user_b else t.user_a end
    left join lateral (select body, user_id, deleted_at from sh_dm_messages where thread_id = t.id order by id desc limit 1) m on true
    where (t.user_a = ${meId} or t.user_b = ${meId}) and m.body is not null
    order by t.last_at desc
    limit 100`;
  return rows.map((r) => ({
    id: Number(r.id),
    peer: { id: Number(r.peer_id), nick: r.nick, avatar: r.avatar_path ? imageUrl(r.avatar_path) : null },
    last: r.deleted ? 'Сообщение удалено' : (r.body ?? '').slice(0, 120),
    lastFromMe: r.from_id === meId,
    lastAt: r.last_at.toISOString(),
    unread: r.unread,
  }));
}

export async function dmUnreadTotal(meId: number): Promise<number> {
  const [r] = await db()<{ n: number }[]>`
    select count(*)::int as n from sh_dm_messages x join sh_dm_threads t on t.id = x.thread_id
    where (t.user_a = ${meId} or t.user_b = ${meId}) and x.user_id <> ${meId} and x.deleted_at is null
      and x.id > case when t.user_a = ${meId} then t.a_read else t.b_read end`;
  return r?.n ?? 0;
}

type Row = { id: number; user_id: number; body: string; created_at: Date; edited_at: Date | null; deleted_at: Date | null };
const toMsg = (r: Row): DmMessage => ({
  id: Number(r.id),
  userId: Number(r.user_id),
  body: r.deleted_at ? '' : r.body,
  at: r.created_at.toISOString(),
  edited: !!r.edited_at,
  deleted: !!r.deleted_at,
});

/** Последние сообщения (или до before), по возрастанию. */
export async function dmMessages(thread: number, before?: number): Promise<DmMessage[]> {
  const rows = await db()<Row[]>`
    select id, user_id, body, created_at, edited_at, deleted_at from sh_dm_messages
    where thread_id = ${thread} ${before ? db()`and id < ${before}` : db()``}
    order by id desc limit ${DM_PAGE}`;
  return rows.reverse().map(toMsg);
}

/** Новые после after и изменённые за последние минуты — для обновления открытой переписки. */
export async function dmSince(thread: number, after: number, changedSince: Date): Promise<DmMessage[]> {
  const rows = await db()<Row[]>`
    select id, user_id, body, created_at, edited_at, deleted_at from sh_dm_messages
    where thread_id = ${thread} and (id > ${after} or greatest(edited_at, deleted_at) > ${changedSince})
    order by id limit 200`;
  return rows.map(toMsg);
}

/** До какого сообщения дочитал собеседник. */
export async function peerRead(thread: number, meId: number): Promise<number> {
  const [t] = await db()<{ r: number }[]>`
    select case when user_a = ${meId} then b_read else a_read end as r from sh_dm_threads where id = ${thread}`;
  return Number(t?.r ?? 0);
}

export async function markRead(thread: number, meId: number, upTo: number): Promise<void> {
  await db()`
    update sh_dm_threads set
      a_read = case when user_a = ${meId} then greatest(a_read, ${upTo}) else a_read end,
      b_read = case when user_b = ${meId} then greatest(b_read, ${upTo}) else b_read end
    where id = ${thread} and (user_a = ${meId} or user_b = ${meId})`;
}

/** Люди с общими серверами — кому можно написать. */
export async function dmContacts(meId: number): Promise<DmPeer[]> {
  const rows = await db()<{ id: number; nick: string; avatar_path: string | null }[]>`
    select distinct u.id, u.nick, u.avatar_path from sh_members a
    join sh_members b on b.server_id = a.server_id and b.user_id <> a.user_id
    join users u on u.id = b.user_id
    where a.user_id = ${meId} and u.banned_at is null
    order by u.nick limit 500`;
  return rows.map((u) => ({ id: Number(u.id), nick: u.nick, avatar: u.avatar_path ? imageUrl(u.avatar_path) : null }));
}
