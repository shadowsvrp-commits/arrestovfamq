'use server';

import { revalidatePath } from 'next/cache';
import { clearServerIcon, setServerIcon } from '@/lib/avatar';
import { APP_ICONS } from '@/components/shader/AppIcon';
import type { CurrentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { memberOrNull, staffWith } from '@/lib/guard';
import { ALL_PERMS, CHANNEL_PERMS, has, P } from '@/lib/shader/perms';
import { ctxById, memberTop, serverLog, type ShCtx } from '@/lib/shader/server';

type Done = { ok: true } | { ok: false; error: string };
const fail = (error: string): Done => ({ ok: false, error });
const toId = (x: unknown) => (Number.isSafeInteger(Number(x)) && Number(x) > 0 ? Number(x) : null);
const text = (x: unknown, max: number) => String(x ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const CHANNEL_MASK = CHANNEL_PERMS.reduce((a, k) => a | P[k], 0);

async function actor(serverId: unknown, need: number): Promise<{ me: CurrentUser; ctx: ShCtx } | Done> {
  const me = await memberOrNull();
  const sid = toId(serverId);
  if (!me || !sid) return fail('Войдите в аккаунт');
  const ctx = await ctxById(sid, me);
  if (!ctx) return fail('Вы не участник этого сервера');
  if (!has(ctx.base, need)) return fail('Недостаточно прав');
  return { me, ctx };
}
const isDone = (x: unknown): x is Done => typeof x === 'object' && x !== null && 'ok' in x;
const refresh = (ctx: ShCtx) => revalidatePath(`/shader/s/${ctx.server.slug}`, 'layout');

/** Добавлять можно только те права, которые есть у вас самих (как в Discord). */
const grantable = (ctx: ShCtx, before: number, after: number) => ctx.isOwner || (after & ~before & ~ctx.base) === 0;

// ── Сервер ──

export async function shSaveServer(serverId: unknown, form: FormData): Promise<Done> {
  const a = await actor(serverId, P.MANAGE_SERVER);
  if (isDone(a)) return a;
  const name = text(form.get('name'), 40);
  const about = text(form.get('about'), 300);
  if (name.length < 2) return fail('Название — от 2 символов');
  const icon = form.get('icon');
  if (icon instanceof File && icon.size > 0) {
    if (icon.size > 1_900_000) return fail('Картинка — до 2 МБ');
    const r = await setServerIcon(a.ctx.server.id, Buffer.from(await icon.arrayBuffer()));
    if ('error' in r) return fail(r.error);
  } else if (form.get('iconClear') === '1') {
    await clearServerIcon(a.ctx.server.id);
  }
  await db()`update sh_servers set name = ${name}, about = ${about} where id = ${a.ctx.server.id}`;
  if (name !== a.ctx.server.name) await serverLog(a.ctx, `${a.me.nick} переименовал сервер: «${a.ctx.server.name}» → «${name}»`);
  refresh(a.ctx);
  revalidatePath('/shader');
  return { ok: true };
}

// ── Роли ──

export async function shCreateRole(serverId: unknown): Promise<Done & { id?: number }> {
  const a = await actor(serverId, P.MANAGE_ROLES);
  if (isDone(a)) return a;
  const [{ n }] = await db()<{ n: number }[]>`select count(*)::int as n from sh_roles where server_id = ${a.ctx.server.id}`;
  if (n >= 60) return fail('Ролей уже 60 — удалите ненужные');
  const [row] = await db()<{ id: number }[]>`
    insert into sh_roles (server_id, name, color, perms, position) values (${a.ctx.server.id}, 'Новая роль', null, 0, 1) returning id`;
  await serverLog(a.ctx, `${a.me.nick} создал роль «Новая роль»`);
  refresh(a.ctx);
  return { ok: true, id: row!.id };
}

export async function shSaveRole(serverId: unknown, roleId: unknown, form: FormData): Promise<Done> {
  const a = await actor(serverId, P.MANAGE_ROLES);
  if (isDone(a)) return a;
  const role = a.ctx.roles.find((r) => r.id === toId(roleId));
  if (!role) return fail('Роль не найдена');
  if (!role.isEveryone && !a.ctx.isOwner && role.position >= a.ctx.top) return fail('Эта роль выше вашей или равна ей');
  const name = role.isEveryone ? role.name : text(form.get('name'), 32);
  if (!name) return fail('Введите название роли');
  if (!role.isEveryone && name.startsWith('@')) return fail('Название не может начинаться с @');
  const rawColor = String(form.get('color') ?? '').toLowerCase();
  const color = role.isEveryone ? null : /^#[0-9a-f]{6}$/.test(rawColor) ? rawColor : null;
  let perms = 0;
  for (const v of form.getAll('perm')) perms |= Number(v) & ALL_PERMS;
  if (!grantable(a.ctx, role.perms, perms)) return fail('Нельзя выдать роли право, которого нет у вас');
  if (!a.ctx.isOwner && (role.perms & P.ADMIN) && !(perms & P.ADMIN) && !(a.ctx.base & P.ADMIN)) return fail('Снять «Администратор» может только администратор');
  const hoist = !role.isEveryone && form.get('hoist') === 'on';
  const selfAssign = !role.isEveryone && form.get('self') === 'on';
  if (selfAssign && perms !== 0) return fail('Роль, которую берут сами, не должна давать права');
  await db()`
    update sh_roles set name = ${name}, color = ${color}, perms = ${perms}, hoist = ${hoist}, self_assign = ${selfAssign}
    where id = ${role.id}`;
  const changed = role.perms !== perms ? ' (права изменены)' : '';
  await serverLog(a.ctx, `${a.me.nick} изменил роль «${name}»${changed}`);
  refresh(a.ctx);
  return { ok: true };
}

export async function shDeleteRole(serverId: unknown, roleId: unknown): Promise<Done> {
  const a = await actor(serverId, P.MANAGE_ROLES);
  if (isDone(a)) return a;
  const role = a.ctx.roles.find((r) => r.id === toId(roleId));
  if (!role || role.isEveryone) return fail('Эту роль удалить нельзя');
  if (!a.ctx.isOwner && role.position >= a.ctx.top) return fail('Эта роль выше вашей или равна ей');
  await db()`delete from sh_roles where id = ${role.id}`;
  await serverLog(a.ctx, `${a.me.nick} удалил роль «${role.name}»`);
  refresh(a.ctx);
  return { ok: true };
}

/** Поднять (dir = 1) или опустить (dir = -1) роль. Выше своей самой высокой роли поднять нельзя. */
export async function shMoveRole(serverId: unknown, roleId: unknown, dir: number): Promise<Done> {
  const a = await actor(serverId, P.MANAGE_ROLES);
  if (isDone(a)) return a;
  const list = a.ctx.roles.filter((r) => !r.isEveryone); // уже по убыванию позиции
  const i = list.findIndex((r) => r.id === toId(roleId));
  const j = dir > 0 ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return { ok: true };
  if (!a.ctx.isOwner && (list[i].position >= a.ctx.top || list[j].position >= a.ctx.top)) return fail('Можно двигать только роли ниже вашей');
  [list[i], list[j]] = [list[j], list[i]];
  const n = list.length;
  const sql = db();
  await sql.begin(async (tx) => {
    for (let k = 0; k < n; k++) await tx`update sh_roles set position = ${n - k} where id = ${list[k].id}`;
  });
  refresh(a.ctx);
  return { ok: true };
}

// ── Участники ──

async function target(a: { me: CurrentUser; ctx: ShCtx }, userId: unknown) {
  const uid = toId(userId);
  if (!uid) return null;
  const [m] = await db()<{ nick: string; role_ids: number[] | null }[]>`
    select u.nick, (select array_agg(role_id) from sh_member_roles r where r.server_id = m.server_id and r.user_id = m.user_id) as role_ids
    from sh_members m join users u on u.id = m.user_id where m.server_id = ${a.ctx.server.id} and m.user_id = ${uid}`;
  return m ? { id: uid, nick: m.nick, roleIds: (m.role_ids ?? []).map(Number) } : null;
}

export async function shSetMemberRole(serverId: unknown, userId: unknown, roleId: unknown, on: boolean): Promise<Done> {
  const a = await actor(serverId, P.MANAGE_ROLES);
  if (isDone(a)) return a;
  const t = await target(a, userId);
  const role = a.ctx.roles.find((r) => r.id === toId(roleId));
  if (!t || !role || role.isEveryone) return fail('Не найдено');
  if (!a.ctx.isOwner && role.position >= a.ctx.top) return fail('Можно выдавать только роли ниже вашей');
  if (on) {
    await db()`insert into sh_member_roles (server_id, user_id, role_id) values (${a.ctx.server.id}, ${t.id}, ${role.id}) on conflict do nothing`;
  } else {
    await db()`delete from sh_member_roles where server_id = ${a.ctx.server.id} and user_id = ${t.id} and role_id = ${role.id}`;
  }
  await serverLog(a.ctx, on ? `${a.me.nick} выдал ${t.nick} роль «${role.name}»` : `${a.me.nick} снял с ${t.nick} роль «${role.name}»`);
  refresh(a.ctx);
  return { ok: true };
}

/** Сроки тайм-аута — как в Discord. */
const TIMEOUTS: Record<string, number> = { '60s': 60, '5m': 300, '10m': 600, '1h': 3600, '1d': 86400, '1w': 604800 };
const SPAN_TEXT: Record<string, string> = { '60s': '60 секунд', '5m': '5 минут', '10m': '10 минут', '1h': '1 час', '1d': '1 день', '1w': '1 неделю' };

export async function shTimeout(serverId: unknown, userId: unknown, span: string): Promise<Done> {
  const a = await actor(serverId, P.MODERATE);
  if (isDone(a)) return a;
  const t = await target(a, userId);
  if (!t || t.id === a.me.id) return fail('Не найдено');
  if (t.id === a.ctx.server.ownerId || (!a.ctx.isOwner && memberTop(a.ctx, t.roleIds, t.id) >= a.ctx.top)) return fail('Его роль не ниже вашей');
  const sec = TIMEOUTS[span] ?? 0;
  await db()`
    update sh_members set timeout_until = ${sec ? new Date(Date.now() + sec * 1000) : null}
    where server_id = ${a.ctx.server.id} and user_id = ${t.id}`;
  if (sec) await db()`delete from sh_voice where user_id = ${t.id}`;
  await serverLog(a.ctx, sec ? `${a.me.nick} выдал тайм-аут ${t.nick} на ${SPAN_TEXT[span]}` : `${a.me.nick} снял тайм-аут с ${t.nick}`);
  refresh(a.ctx);
  return { ok: true };
}

/** Выгнать: убрать с сервера без бана (вернуться можно). Право «Выгонять» или «Банить». */
export async function shKick(serverId: unknown, userId: unknown): Promise<Done> {
  const a = await actor(serverId, 0);
  if (isDone(a)) return a;
  if (!has(a.ctx.base, P.KICK) && !has(a.ctx.base, P.BAN)) return fail('Недостаточно прав');
  const t = await target(a, userId);
  if (!t || t.id === a.me.id) return fail('Не найдено');
  if (t.id === a.ctx.server.ownerId || (!a.ctx.isOwner && memberTop(a.ctx, t.roleIds, t.id) >= a.ctx.top)) return fail('Его роль не ниже вашей');
  await db().begin(async (tx) => {
    await tx`delete from sh_members where server_id = ${a.ctx.server.id} and user_id = ${t.id}`;
    await tx`delete from sh_voice v using sh_channels c where c.id = v.channel_id and c.server_id = ${a.ctx.server.id} and v.user_id = ${t.id}`;
  });
  await serverLog(a.ctx, `${a.me.nick} выгнал ${t.nick} с сервера`);
  refresh(a.ctx);
  return { ok: true };
}

export async function shBan(serverId: unknown, userId: unknown, reason: string): Promise<Done> {
  const a = await actor(serverId, P.BAN);
  if (isDone(a)) return a;
  const t = await target(a, userId);
  if (!t || t.id === a.me.id) return fail('Не найдено');
  if (t.id === a.ctx.server.ownerId || (!a.ctx.isOwner && memberTop(a.ctx, t.roleIds, t.id) >= a.ctx.top)) return fail('Его роль не ниже вашей');
  const why = text(reason, 200);
  const sql = db();
  await sql.begin(async (tx) => {
    await tx`insert into sh_bans (server_id, user_id, by_id, reason) values (${a.ctx.server.id}, ${t.id}, ${a.me.id}, ${why})
             on conflict (server_id, user_id) do update set by_id = excluded.by_id, reason = excluded.reason, created_at = now()`;
    await tx`delete from sh_members where server_id = ${a.ctx.server.id} and user_id = ${t.id}`;
    await tx`delete from sh_voice v using sh_channels c where c.id = v.channel_id and c.server_id = ${a.ctx.server.id} and v.user_id = ${t.id}`;
  });
  await serverLog(a.ctx, `${a.me.nick} забанил ${t.nick}${why ? `: ${why}` : ''}`);
  refresh(a.ctx);
  return { ok: true };
}

export async function shUnban(serverId: unknown, userId: unknown): Promise<Done> {
  const a = await actor(serverId, P.BAN);
  if (isDone(a)) return a;
  const uid = toId(userId);
  if (!uid) return fail('Не найдено');
  const [row] = await db()<{ nick: string }[]>`
    delete from sh_bans b using users u where u.id = b.user_id and b.server_id = ${a.ctx.server.id} and b.user_id = ${uid} returning u.nick`;
  if (row) {
    if (a.ctx.server.autoJoin) await db()`insert into sh_members (server_id, user_id) values (${a.ctx.server.id}, ${uid}) on conflict do nothing`;
    await serverLog(a.ctx, `${a.me.nick} разбанил ${row.nick}`);
  }
  refresh(a.ctx);
  return { ok: true };
}

// ── Каналы ──

const KINDS = ['category', 'text', 'voice', 'roles'] as const;
const cleanName = (kind: string, raw: unknown) => {
  const s = text(raw, 32);
  return kind === 'text' || kind === 'roles' ? s.toLowerCase().replace(/\s+/g, '-') : s;
};

export async function shCreateChannel(serverId: unknown, form: FormData): Promise<Done & { id?: number }> {
  const a = await actor(serverId, P.MANAGE_CHANNELS);
  if (isDone(a)) return a;
  const kind = String(form.get('kind'));
  if (!(KINDS as readonly string[]).includes(kind)) return fail('Неизвестный тип канала');
  const name = cleanName(kind, form.get('name'));
  if (!name) return fail('Введите название');
  let parent = toId(form.get('parent'));
  if (kind === 'category') parent = null;
  if (parent && !a.ctx.channels.some((c) => c.id === parent && c.kind === 'category')) return fail('Категория не найдена');
  const [{ n }] = await db()<{ n: number }[]>`select count(*)::int as n from sh_channels where server_id = ${a.ctx.server.id}`;
  if (n >= 200) return fail('Каналов уже 200');
  const [row] = await db()<{ id: number }[]>`
    insert into sh_channels (server_id, parent_id, kind, name, emoji, topic, position)
    values (${a.ctx.server.id}, ${parent}, ${kind}, ${name}, ${text(form.get('emoji'), 8)}, ${text(form.get('topic'), 200)},
      (select coalesce(max(position), 0) + 1 from sh_channels where server_id = ${a.ctx.server.id}
         and parent_id is not distinct from ${parent} and (kind = 'category') = ${kind === 'category'}))
    returning id`;
  await serverLog(a.ctx, `${a.me.nick} создал ${kind === 'category' ? 'категорию' : 'канал'} «${name}»`);
  refresh(a.ctx);
  return { ok: true, id: row!.id };
}

export async function shSaveChannel(serverId: unknown, channelId: unknown, form: FormData): Promise<Done> {
  const a = await actor(serverId, P.MANAGE_CHANNELS);
  if (isDone(a)) return a;
  const ch = a.ctx.channels.find((c) => c.id === toId(channelId));
  if (!ch || !has(ch.perms, P.VIEW)) return fail('Канал не найден');
  const name = cleanName(ch.kind, form.get('name'));
  if (!name) return fail('Введите название');
  let parent = ch.kind === 'category' ? null : toId(form.get('parent'));
  if (parent && !a.ctx.channels.some((c) => c.id === parent && c.kind === 'category')) parent = null;
  const moved = parent !== ch.parentId;
  await db()`
    update sh_channels set name = ${name}, emoji = ${text(form.get('emoji'), 8)}, topic = ${text(form.get('topic'), 200)},
      parent_id = ${parent},
      position = case when ${moved} then (select coalesce(max(position), 0) + 1 from sh_channels
        where server_id = ${a.ctx.server.id} and parent_id is not distinct from ${parent} and kind <> 'category') else position end
    where id = ${ch.id}`;
  await serverLog(a.ctx, `${a.me.nick} изменил канал «${name}»`);
  refresh(a.ctx);
  return { ok: true };
}

export async function shDeleteChannel(serverId: unknown, channelId: unknown): Promise<Done> {
  const a = await actor(serverId, P.MANAGE_CHANNELS);
  if (isDone(a)) return a;
  const ch = a.ctx.channels.find((c) => c.id === toId(channelId));
  if (!ch || !has(ch.perms, P.VIEW)) return fail('Канал не найден');
  if (ch.id === a.ctx.server.logChannelId) return fail('Это канал журнала — его удалить нельзя');
  await db()`delete from sh_channels where id = ${ch.id}`;
  await serverLog(a.ctx, `${a.me.nick} удалил ${ch.kind === 'category' ? 'категорию' : 'канал'} «${ch.name}»`);
  refresh(a.ctx);
  return { ok: true };
}

export async function shMoveChannel(serverId: unknown, channelId: unknown, dir: number): Promise<Done> {
  const a = await actor(serverId, P.MANAGE_CHANNELS);
  if (isDone(a)) return a;
  const ch = a.ctx.channels.find((c) => c.id === toId(channelId));
  if (!ch) return fail('Канал не найден');
  const sib = a.ctx.channels
    .filter((c) => c.parentId === ch.parentId && (c.kind === 'category') === (ch.kind === 'category'))
    .sort((x, y) => x.position - y.position || x.id - y.id);
  const i = sib.findIndex((c) => c.id === ch.id);
  const j = dir > 0 ? i - 1 : i + 1;
  if (j < 0 || j >= sib.length) return { ok: true };
  [sib[i], sib[j]] = [sib[j], sib[i]];
  const base = Math.min(...sib.map((c) => c.position));
  await db().begin(async (tx) => {
    for (let k = 0; k < sib.length; k++) await tx`update sh_channels set position = ${base + k} where id = ${sib[k].id}`;
  });
  refresh(a.ctx);
  return { ok: true };
}

/** Правило роли на канале: allow/deny только канальных прав и только тех, что есть у вас. */
export async function shSetOverwrite(serverId: unknown, channelId: unknown, roleId: unknown, allow: number, deny: number): Promise<Done> {
  const a = await actor(serverId, P.MANAGE_CHANNELS);
  if (isDone(a)) return a;
  const ch = a.ctx.channels.find((c) => c.id === toId(channelId));
  const role = a.ctx.roles.find((r) => r.id === toId(roleId));
  if (!ch || !role || !has(ch.perms, P.VIEW)) return fail('Не найдено');
  if (!role.isEveryone && !a.ctx.isOwner && role.position >= a.ctx.top) return fail('Можно настраивать только роли ниже вашей');
  const al = Number(allow) & CHANNEL_MASK;
  const de = Number(deny) & CHANNEL_MASK & ~al;
  if (!a.ctx.isOwner && ((al | de) & ~a.ctx.base) !== 0) return fail('Нельзя менять права, которых нет у вас');
  const sql = db();
  await sql.begin(async (tx) => {
    // канал, который брал правила категории, получает их копию — дальше правила свои
    if (ch.synced && ch.parentId) {
      await tx`insert into sh_overwrites (channel_id, role_id, allow, deny)
               select ${ch.id}, role_id, allow, deny from sh_overwrites where channel_id = ${ch.parentId}
               on conflict do nothing`;
    }
    if (al === 0 && de === 0) await tx`delete from sh_overwrites where channel_id = ${ch.id} and role_id = ${role.id}`;
    else
      await tx`insert into sh_overwrites (channel_id, role_id, allow, deny) values (${ch.id}, ${role.id}, ${al}, ${de})
               on conflict (channel_id, role_id) do update set allow = excluded.allow, deny = excluded.deny`;
  });
  await serverLog(a.ctx, `${a.me.nick} изменил права роли «${role.name}» в «${ch.name}»`);
  refresh(a.ctx);
  return { ok: true };
}

/** Снова брать права у категории. */
export async function shSyncChannel(serverId: unknown, channelId: unknown): Promise<Done> {
  const a = await actor(serverId, P.MANAGE_CHANNELS);
  if (isDone(a)) return a;
  const ch = a.ctx.channels.find((c) => c.id === toId(channelId));
  if (!ch || !ch.parentId) return fail('Канал не в категории');
  await db()`delete from sh_overwrites where channel_id = ${ch.id}`;
  await serverLog(a.ctx, `${a.me.nick} синхронизировал права «${ch.name}» с категорией`);
  refresh(a.ctx);
  return { ok: true };
}

// ── Программы (каталог SHADER): Head Admin сайта и выше ──

function cleanUrl(kind: string, raw: unknown): string | null {
  const s = String(raw ?? '').trim();
  if (kind === 'soon' || kind === 'launcher') return '';
  if (kind === 'web' && /^\/[A-Za-z0-9/_\-.?=&%#]*$/.test(s) && !s.startsWith('//')) return s;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export async function shSaveApp(form: FormData): Promise<Done> {
  const me = await staffWith('settings');
  if (!me) return fail('Каталог меняет Head Admin сайта');
  const id = toId(form.get('id'));
  const kind = String(form.get('kind'));
  if (!['web', 'download', 'launcher', 'soon'].includes(kind)) return fail('Неизвестный тип');
  const name = text(form.get('name'), 40);
  if (name.length < 2) return fail('Название — от 2 символов');
  const url = cleanUrl(kind, form.get('url'));
  if (url === null) return fail(kind === 'web' ? 'Ссылка: путь сайта (/...) или https://' : 'Ссылка должна начинаться с https://');
  const icon = (APP_ICONS as readonly string[]).includes(String(form.get('icon'))) ? String(form.get('icon')) : 'app';
  const tagline = text(form.get('tagline'), 80);
  const about = text(form.get('about'), 400);
  const enabled = form.get('enabled') === 'on';
  if (id) {
    await db()`update sh_apps set name = ${name}, kind = ${kind}, url = ${url}, icon = ${icon}, tagline = ${tagline}, about = ${about}, enabled = ${enabled} where id = ${id}`;
  } else {
    const slug = `app-${Date.now().toString(36)}`;
    await db()`insert into sh_apps (slug, name, kind, url, icon, tagline, about, enabled, position)
               values (${slug}, ${name}, ${kind}, ${url}, ${icon}, ${tagline}, ${about}, ${enabled}, (select coalesce(max(position), 0) + 1 from sh_apps))`;
  }
  revalidatePath('/shader', 'layout');
  return { ok: true };
}

export async function shDeleteApp(id: unknown): Promise<Done> {
  const me = await staffWith('settings');
  const appId = toId(id);
  if (!me || !appId) return fail('Каталог меняет Head Admin сайта');
  await db()`delete from sh_apps where id = ${appId}`;
  revalidatePath('/shader', 'layout');
  return { ok: true };
}

export async function shMoveApp(id: unknown, dir: number): Promise<Done> {
  const me = await staffWith('settings');
  const appId = toId(id);
  if (!me || !appId) return fail('Каталог меняет Head Admin сайта');
  const list = await db()<{ id: number }[]>`select id from sh_apps order by position, id`;
  const i = list.findIndex((x) => x.id === appId);
  const j = dir > 0 ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return { ok: true };
  [list[i], list[j]] = [list[j], list[i]];
  await db().begin(async (tx) => {
    for (let k = 0; k < list.length; k++) await tx`update sh_apps set position = ${k} where id = ${list[k].id}`;
  });
  revalidatePath('/shader', 'layout');
  return { ok: true };
}
