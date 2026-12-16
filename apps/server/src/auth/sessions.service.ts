import { Injectable } from '@nestjs/common';
import type { Ctx } from '../common/client.js';
import { randomToken, sha256 } from '../common/crypto.js';
import { num, sql } from '../db/db.js';

const DAYS = 60;
export const TOKEN_RE = /^shd_[A-Za-z0-9_-]{43}$/;
export const DEVICE_RE = /^dev_[A-Za-z0-9_-]{43}$/;

export type SessionRow = { id: number; client: string; ip: string | null; userAgent: string; createdAt: Date; lastSeenAt: Date; current: boolean };

/** Сеансы (токены входа) и доверенные устройства. В базе — только sha256 от секретов. */
@Injectable()
export class Sessions {
  async issue(userId: number, ctx: Ctx, deviceId: number | null) {
    const token = `shd_${randomToken(32)}`;
    const [row] = await sql<{ id: bigint }[]>`
      insert into sessions (user_id, token_hash, device_id, client, ip, user_agent, expires_at)
      values (${userId}, ${sha256(token)}, ${deviceId}, ${ctx.client}, ${ctx.ip}, ${ctx.ua}, now() + ${`${DAYS} days`}::interval)
      returning id`;
    return { token, sessionId: num(row!.id) };
  }

  /** Найти живой сеанс по токену. Продлевает срок и отмечает «был в сети» не чаще раза в минуту. */
  async lookup(token: string) {
    if (!TOKEN_RE.test(token)) return null;
    const [s] = await sql<{ id: bigint; user_id: bigint; stale: boolean }[]>`
      select s.id, s.user_id, s.last_seen_at < now() - interval '1 minute' as stale
      from sessions s join users u on u.id = s.user_id
      where s.token_hash = ${sha256(token)} and s.revoked_at is null and s.expires_at > now() and u.disabled_at is null`;
    if (!s) return null;
    if (s.stale) await sql`update sessions set last_seen_at = now(), expires_at = now() + ${`${DAYS} days`}::interval where id = ${s.id}`;
    return { sessionId: num(s.id), userId: num(s.user_id) };
  }

  async trustedDevice(userId: number, deviceToken: string | undefined) {
    if (!deviceToken || !DEVICE_RE.test(deviceToken)) return null;
    const [d] = await sql<{ id: bigint }[]>`
      update devices set last_seen_at = now() where user_id = ${userId} and token_hash = ${sha256(deviceToken)} returning id`;
    return d ? num(d.id) : null;
  }

  async trustDevice(userId: number, ctx: Ctx) {
    const deviceToken = `dev_${randomToken(32)}`;
    const [d] = await sql<{ id: bigint }[]>`
      insert into devices (user_id, token_hash, name) values (${userId}, ${sha256(deviceToken)}, ${ctx.client || ctx.ua.slice(0, 100)}) returning id`;
    return { deviceToken, deviceId: num(d!.id) };
  }

  async list(userId: number, currentId: number): Promise<SessionRow[]> {
    const rows = await sql<{ id: bigint; client: string; ip: string | null; user_agent: string; created_at: Date; last_seen_at: Date }[]>`
      select id, client, host(ip) as ip, user_agent, created_at, last_seen_at from sessions
      where user_id = ${userId} and revoked_at is null and expires_at > now()
      order by last_seen_at desc`;
    return rows.map((r) => ({ id: num(r.id), client: r.client, ip: r.ip, userAgent: r.user_agent, createdAt: r.created_at, lastSeenAt: r.last_seen_at, current: num(r.id) === currentId }));
  }

  async revoke(userId: number, id: number) {
    const r = await sql`update sessions set revoked_at = now() where id = ${id} and user_id = ${userId} and revoked_at is null returning id`;
    return r.length > 0;
  }

  async revokeOthers(userId: number, keepId: number | null) {
    const r = await sql`update sessions set revoked_at = now() where user_id = ${userId} and revoked_at is null and id is distinct from ${keepId} returning id`;
    return r.length;
  }

  async forgetDevices(userId: number) {
    await sql`delete from devices where user_id = ${userId}`;
  }
}
