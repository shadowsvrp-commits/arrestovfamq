'use server';

import { db } from '@/lib/db';
import { memberOrNull } from '@/lib/guard';
import { has, MSG_MAX, P } from '@/lib/shader/perms';
import { ctxByChannel, ctxById, getMessage, getMessages, serverLog, type ShMessage } from '@/lib/shader/server';

type Done = { ok: true } | { ok: false; error: string };
export type ShSendResult = { ok: true; message: ShMessage } | { ok: false; error: string };

const EDIT_WINDOW_H = 24;

const clean = (raw: unknown) =>
  String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f​-‏‪-‮⁦-⁩]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const toId = (x: unknown) => (Number.isSafeInteger(Number(x)) && Number(x) > 0 ? Number(x) : null);

async function tooFast(userId: number): Promise<string | null> {
  const [recent] = await db()<{ n: number; last: Date | null }[]>`
    select count(*)::int as n, max(created_at) as last
    from sh_messages where user_id = ${userId} and created_at > now() - interval '1 minute'`;
  if (recent?.last && Date.now() - recent.last.getTime() < 800) return 'Не так быстро';
  if ((recent?.n ?? 0) >= 25) return 'Слишком много сообщений, подождите минуту';
  return null;
}

export async function shSend(channelId: unknown, raw: string, replyTo?: number | null): Promise<ShSendResult> {
  const me = await memberOrNull();
  const id = toId(channelId);
  if (!me || !id) return { ok: false, error: 'Войдите в аккаунт' };
  const found = await ctxByChannel(id, me);
  if (!found) return { ok: false, error: 'Канал недоступен' };
  const { ctx, channel } = found;
  if (channel.kind !== 'text' || !has(channel.perms, P.VIEW)) return { ok: false, error: 'Канал недоступен' };
  if (!has(channel.perms, P.SEND)) return { ok: false, error: 'В этом канале у вас нет права писать' };
  if (ctx.timeoutUntil && !ctx.isOwner) return { ok: false, error: 'У вас тайм-аут: писать пока нельзя' };
  const body = clean(raw);
  if (!body) return { ok: false, error: 'Пустое сообщение' };
  if (body.length > MSG_MAX) return { ok: false, error: `Максимум ${MSG_MAX} символов` };
  const fast = await tooFast(me.id);
  if (fast) return { ok: false, error: fast };
  let reply: number | null = null;
  const want = toId(replyTo);
  if (want) {
    const [r] = await db()<{ id: number }[]>`select id from sh_messages where id = ${want} and channel_id = ${id} and deleted_at is null`;
    if (!r) return { ok: false, error: 'Сообщение, на которое вы отвечаете, удалено' };
    reply = r.id;
  }
  const [row] = await db()<{ id: number }[]>`
    insert into sh_messages (channel_id, user_id, body, reply_to) values (${id}, ${me.id}, ${body}, ${reply}) returning id`;
  await shMarkRead(id, row!.id);
  return { ok: true, message: (await getMessage(row!.id))! };
}

export async function shEdit(messageId: unknown, raw: string): Promise<Done> {
  const me = await memberOrNull();
  const id = toId(messageId);
  if (!me || !id) return { ok: false, error: 'Нет доступа' };
  const body = clean(raw);
  if (!body) return { ok: false, error: 'Пустое сообщение — удалите его, если не нужно' };
  if (body.length > MSG_MAX) return { ok: false, error: `Максимум ${MSG_MAX} символов` };
  const [m] = await db()<{ user_id: number | null; channel_id: number; body: string; created_at: Date; deleted_at: Date | null }[]>`
    select user_id, channel_id, body, created_at, deleted_at from sh_messages where id = ${id}`;
  if (!m || m.deleted_at) return { ok: false, error: 'Сообщение удалено' };
  if (Number(m.user_id) !== me.id) return { ok: false, error: 'Можно править только свои сообщения' };
  const found = await ctxByChannel(m.channel_id, me);
  if (!found || !has(found.channel.perms, P.VIEW)) return { ok: false, error: 'Канал недоступен' };
  if (Date.now() - m.created_at.getTime() > EDIT_WINDOW_H * 3600_000) return { ok: false, error: 'Править можно в течение суток' };
  if (m.body === body) return { ok: true };
  await db()`update sh_messages set body = ${body}, edited_at = now(), changed_at = now() where id = ${id} and deleted_at is null`;
  return { ok: true };
}

/** Своё — всегда; чужое — с правом «Управлять сообщениями». */
export async function shDelete(messageId: unknown): Promise<Done> {
  const me = await memberOrNull();
  const id = toId(messageId);
  if (!me || !id) return { ok: false, error: 'Нет доступа' };
  const [m] = await db()<{ user_id: number | null; channel_id: number; deleted_at: Date | null }[]>`
    select user_id, channel_id, deleted_at from sh_messages where id = ${id}`;
  if (!m || m.deleted_at) return { ok: true };
  const found = await ctxByChannel(m.channel_id, me);
  if (!found || !has(found.channel.perms, P.VIEW)) return { ok: false, error: 'Канал недоступен' };
  const mine = Number(m.user_id) === me.id;
  if (!mine && !has(found.channel.perms, P.MANAGE_MESSAGES)) return { ok: false, error: 'Удалять чужие сообщения может модератор' };
  await db()`update sh_messages set body = '-', deleted_at = now(), changed_at = now() where id = ${id} and deleted_at is null`;
  return { ok: true };
}

export async function shOlder(channelId: unknown, beforeId: unknown): Promise<ShMessage[]> {
  const me = await memberOrNull();
  const id = toId(channelId);
  const before = toId(beforeId);
  if (!me || !id || !before) return [];
  const found = await ctxByChannel(id, me);
  if (!found || found.channel.kind !== 'text' || !has(found.channel.perms, P.VIEW)) return [];
  return getMessages(id, before, 60);
}

export async function shMarkRead(channelId: unknown, lastId: unknown): Promise<void> {
  const me = await memberOrNull();
  const id = toId(channelId);
  const last = toId(lastId);
  if (!me || !id || !last) return;
  await db()`
    insert into sh_reads (user_id, channel_id, last_id)
    select ${me.id}, ${id}, least(${last}, coalesce(max(m.id), 0)) from sh_messages m where m.channel_id = ${id}
    on conflict (user_id, channel_id) do update set last_id = greatest(sh_reads.last_id, excluded.last_id)`;
}

/** Взять или снять роль из #give-roles (только роли с отметкой «можно взять самому»). */
export async function shToggleSelfRole(serverId: unknown, roleId: unknown): Promise<Done & { on?: boolean }> {
  const me = await memberOrNull();
  const sid = toId(serverId);
  const rid = toId(roleId);
  if (!me || !sid || !rid) return { ok: false, error: 'Нет доступа' };
  const ctx = await ctxById(sid, me);
  const role = ctx?.roles.find((r) => r.id === rid);
  if (!ctx || !role || !role.selfAssign || role.isEveryone) return { ok: false, error: 'Эту роль выдают вручную' };
  if (ctx.myRoleIds.has(rid)) {
    await db()`delete from sh_member_roles where server_id = ${sid} and user_id = ${me.id} and role_id = ${rid}`;
    return { ok: true, on: false };
  }
  await db()`insert into sh_member_roles (server_id, user_id, role_id) values (${sid}, ${me.id}, ${rid}) on conflict do nothing`;
  await serverLog(ctx, `${me.nick} взял роль «${role.name}» в #give-roles`);
  return { ok: true, on: true };
}

// ── Голосовые каналы: присутствие и сигналы WebRTC (звук идёт напрямую между участниками) ──

type VoiceJoin = { ok: true; peers: number[]; canSpeak: boolean } | { ok: false; error: string };

export async function shVoiceJoin(channelId: unknown): Promise<VoiceJoin> {
  const me = await memberOrNull();
  const id = toId(channelId);
  if (!me || !id) return { ok: false, error: 'Войдите в аккаунт' };
  const found = await ctxByChannel(id, me);
  if (!found || found.channel.kind !== 'voice' || !has(found.channel.perms, P.VIEW)) return { ok: false, error: 'Канал недоступен' };
  if (!has(found.channel.perms, P.CONNECT)) return { ok: false, error: 'Нет права подключаться к этому каналу' };
  if (found.ctx.timeoutUntil && !found.ctx.isOwner) return { ok: false, error: 'У вас тайм-аут' };
  const [{ n }] = await db()<{ n: number }[]>`
    select count(*)::int as n from sh_voice where channel_id = ${id} and user_id <> ${me.id} and seen_at > now() - interval '30 seconds'`;
  if (n >= 10) return { ok: false, error: 'В канале уже 10 человек' };
  const canSpeak = has(found.channel.perms, P.SPEAK);
  await db()`
    insert into sh_voice (user_id, channel_id, muted) values (${me.id}, ${id}, ${!canSpeak})
    on conflict (user_id) do update set channel_id = excluded.channel_id, muted = excluded.muted, joined_at = now(), seen_at = now()`;
  await db()`delete from sh_signals where created_at < now() - interval '2 minutes'`;
  const peers = await db()<{ user_id: number }[]>`
    select user_id from sh_voice where channel_id = ${id} and user_id <> ${me.id} and seen_at > now() - interval '30 seconds'`;
  return { ok: true, peers: peers.map((p) => p.user_id), canSpeak };
}

/** Раз в 10 с: «я ещё здесь». false — канал больше недоступен (права, тайм-аут, бан). */
export async function shVoicePing(channelId: unknown, muted: boolean): Promise<boolean> {
  const me = await memberOrNull();
  const id = toId(channelId);
  if (!me || !id) return false;
  const found = await ctxByChannel(id, me);
  const ok = !!found && has(found.channel.perms, P.CONNECT) && (!found.ctx.timeoutUntil || found.ctx.isOwner);
  if (!ok) {
    await db()`delete from sh_voice where user_id = ${me.id}`;
    return false;
  }
  const mute = muted || !has(found.channel.perms, P.SPEAK);
  const rows = await db()`update sh_voice set seen_at = now(), muted = ${mute} where user_id = ${me.id} and channel_id = ${id} returning 1`;
  return rows.length > 0;
}

export async function shVoiceLeave(): Promise<void> {
  const me = await memberOrNull();
  if (me) await db()`delete from sh_voice where user_id = ${me.id}`;
}

export async function shVoiceSignal(channelId: unknown, toUser: unknown, kind: string, payload: string): Promise<boolean> {
  const me = await memberOrNull();
  const id = toId(channelId);
  const to = toId(toUser);
  if (!me || !id || !to || !['offer', 'answer', 'bye'].includes(kind) || typeof payload !== 'string' || payload.length > 20000) return false;
  const rows = await db()<{ n: number }[]>`
    select count(*)::int as n from sh_voice where channel_id = ${id} and user_id in (${me.id}, ${to}) and seen_at > now() - interval '30 seconds'`;
  if ((rows[0]?.n ?? 0) < 2) return false;
  const [recent] = await db()<{ n: number }[]>`select count(*)::int as n from sh_signals where from_id = ${me.id} and created_at > now() - interval '10 seconds'`;
  if ((recent?.n ?? 0) > 60) return false;
  await db()`insert into sh_signals (channel_id, from_id, to_id, kind, payload) values (${id}, ${me.id}, ${to}, ${kind}, ${payload})`;
  return true;
}
