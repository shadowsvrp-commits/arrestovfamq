import { Injectable } from '@nestjs/common';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { z } from 'zod';
import type { Ctx } from '../common/client.js';
import { randomToken, sha256 } from '../common/crypto.js';
import { badRequest, fail, notFound } from '../common/errors.js';
import { limit } from '../common/ratelimit.js';
import { oneLine, parse } from '../common/validate.js';
import { config } from '../config.js';
import { num, sql } from '../db/db.js';
import { redis } from '../db/redis.js';
import { Notifier } from '../notify/notifier.service.js';
import { record } from './events.js';

type Row = { id: bigint; user_id: bigint; credential_id: string; public_key: Buffer; counter: bigint; transports: string[] };

/** Ключи доступа (passkeys): вход по отпечатку, лицу или PIN устройства, без пароля. */
@Injectable()
export class Passkeys {
  constructor(private notifier: Notifier) {}

  async registrationOptions(userId: number) {
    const [u] = await sql<{ username: string; display_name: string }[]>`select username, display_name from users where id = ${userId}`;
    const existing = await sql<{ credential_id: string; transports: string[] }[]>`select credential_id, transports from passkeys where user_id = ${userId}`;
    if (existing.length >= 10) badRequest('Можно добавить до 10 ключей доступа');
    const options = await generateRegistrationOptions({
      rpName: config.PASSKEY_RP_NAME,
      rpID: config.PASSKEY_RP_ID,
      userName: u!.username,
      userDisplayName: u!.display_name,
      userID: new TextEncoder().encode(`shader:${userId}`),
      attestationType: 'none',
      excludeCredentials: existing.map((c) => ({ id: c.credential_id, transports: c.transports as never })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    await redis.set(`pk-reg:${userId}`, options.challenge, 'EX', 300);
    return options;
  }

  async register(userId: number, body: unknown, ctx: Ctx) {
    const b = parse(z.object({ response: z.record(z.string(), z.unknown()), name: z.string().max(40).optional() }), body);
    const challenge = await redis.getdel(`pk-reg:${userId}`);
    if (!challenge) badRequest('Время вышло. Попробуйте добавить ключ ещё раз.');
    const v = await verifyRegistrationResponse({
      response: b.response as unknown as RegistrationResponseJSON,
      expectedChallenge: challenge,
      expectedOrigin: config.passkeyOrigins,
      expectedRPID: config.PASSKEY_RP_ID,
      requireUserVerification: true,
    }).catch(() => null);
    if (!v?.verified) badRequest('Устройство не подтвердило ключ');
    const c = v.registrationInfo.credential;
    const name = oneLine(b.name ?? '') || 'Ключ доступа';
    await sql`
      insert into passkeys (user_id, credential_id, public_key, counter, transports, name)
      values (${userId}, ${c.id}, ${Buffer.from(c.publicKey)}, ${c.counter}, ${(c.transports ?? []) as string[]}, ${name})`;
    await record(userId, 'passkey_added', ctx, { name });
    await this.notifier.security(userId, 'Добавлен ключ доступа', `«${name}». Теперь с ним можно входить без пароля.`);
    return { ok: true };
  }

  async list(userId: number) {
    const rows = await sql<{ id: bigint; name: string; created_at: Date; last_used_at: Date | null }[]>`
      select id, name, created_at, last_used_at from passkeys where user_id = ${userId} order by created_at`;
    return rows.map((r) => ({ id: num(r.id), name: r.name, createdAt: r.created_at, lastUsedAt: r.last_used_at }));
  }

  async remove(userId: number, id: number, ctx: Ctx) {
    const r = await sql<{ name: string }[]>`delete from passkeys where id = ${id} and user_id = ${userId} returning name`;
    if (!r.length) notFound('Ключ не найден');
    await record(userId, 'passkey_removed', ctx, { name: r[0]!.name });
    await this.notifier.security(userId, 'Удалён ключ доступа', `«${r[0]!.name}».`);
    return { ok: true };
  }

  /** Начать вход ключом: устройство само предложит подходящий ключ (discoverable credential). */
  async loginOptions(ctx: Ctx) {
    await limit(`pk-login-ip:${ctx.ip}`, 30, 900, 'Слишком много попыток входа');
    const options = await generateAuthenticationOptions({ rpID: config.PASSKEY_RP_ID, userVerification: 'required' });
    const ticket = randomToken(24);
    await redis.set(`pk-auth:${sha256(ticket).toString('hex')}`, options.challenge, 'EX', 300);
    return { ticket, options };
  }

  /** Проверить ответ устройства. Возвращает id пользователя. */
  async login(body: unknown): Promise<number> {
    const b = parse(z.object({ ticket: z.string().min(20).max(64), response: z.record(z.string(), z.unknown()) }), body);
    const challenge = await redis.getdel(`pk-auth:${sha256(b.ticket).toString('hex')}`);
    if (!challenge) badRequest('Время вышло. Попробуйте ещё раз.');
    const response = b.response as unknown as AuthenticationResponseJSON;
    const [row] = await sql<Row[]>`select * from passkeys where credential_id = ${String(response.id ?? '')}`;
    if (!row) fail(401, 'unknown_passkey', 'Этот ключ не привязан ни к одному аккаунту');
    const v = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge,
      expectedOrigin: config.passkeyOrigins,
      expectedRPID: config.PASSKEY_RP_ID,
      credential: { id: row.credential_id, publicKey: new Uint8Array(row.public_key), counter: num(row.counter), transports: row.transports as never },
      requireUserVerification: true,
    }).catch(() => null);
    if (!v?.verified) fail(401, 'passkey_failed', 'Ключ не прошёл проверку');
    await sql`update passkeys set counter = ${v.authenticationInfo.newCounter}, last_used_at = now() where id = ${row.id}`;
    const [u] = await sql<{ disabled_at: Date | null }[]>`select disabled_at from users where id = ${row.user_id}`;
    if (u?.disabled_at) fail(403, 'disabled', 'Аккаунт заблокирован');
    return num(row.user_id);
  }
}
