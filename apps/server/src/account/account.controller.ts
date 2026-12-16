import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import QRCode from 'qrcode';
import { z } from 'zod';
import { describe } from '../auth/auth.service.js';
import { Authed, Me, type AuthInfo } from '../auth/auth.guard.js';
import { Codes } from '../auth/codes.service.js';
import { record } from '../auth/events.js';
import { Passkeys } from '../auth/passkeys.service.js';
import { SecondFactor } from '../auth/second-factor.service.js';
import { Sessions } from '../auth/sessions.service.js';
import { newTotpSecret, otpauthUrl, checkTotp } from '../auth/totp.js';
import { ctxOf } from '../common/client.js';
import { checkPassword, hashPassword, seal } from '../common/crypto.js';
import { badRequest, conflict, fail, notFound } from '../common/errors.js';
import { limit } from '../common/ratelimit.js';
import { code, contact, password, type Contact } from '../common/rules.js';
import { parse } from '../common/validate.js';
import { config } from '../config.js';
import { num, sql } from '../db/db.js';
import { redis } from '../db/redis.js';
import { Notifier } from '../notify/notifier.service.js';
import { findByContact, getMe, primaryContact, userById } from '../users/repo.js';
import { Storage } from '../users/storage.service.js';

const KIND_LABEL = { email: 'Почта', phone: 'Телефон' } as const;

/** Свой аккаунт: пароль, контакты, сеансы, история, двухфакторная защита, ключи, уведомления. */
@Controller('me')
@Authed()
export class AccountController {
  constructor(
    private sessions: Sessions,
    private codes: Codes,
    private notifier: Notifier,
    private second: SecondFactor,
    private passkeys: Passkeys,
    private storage: Storage,
  ) {}

  @Get()
  me(@Me() me: AuthInfo) {
    return getMe(me.userId);
  }

  /** Подтвердить, что это владелец: текущий пароль. */
  private async confirm(userId: number, pass: unknown) {
    await limit(`confirm:${userId}`, 10, 900, 'Слишком много попыток');
    const u = await userById(userId);
    if (typeof pass !== 'string' || !u || !(await checkPassword(u.password_hash, pass))) fail(403, 'bad_password', 'Неверный текущий пароль');
    return u;
  }

  // ───────── Пароль ─────────
  @Post('password') @HttpCode(200)
  async changePassword(@Me() me: AuthInfo, @Body() body: unknown, @Req() req: Request) {
    const b = parse(z.object({ current: z.string(), next: password }), body);
    const u = await this.confirm(me.userId, b.current);
    if (b.next === b.current) badRequest('Новый пароль совпадает со старым');
    if (b.next.toLowerCase().includes(u.username.toLowerCase())) badRequest('Пароль не должен содержать имя пользователя');
    await sql`update users set password_hash = ${await hashPassword(b.next)}, password_changed_at = now() where id = ${me.userId}`;
    const closed = await this.sessions.revokeOthers(me.userId, me.sessionId);
    const ctx = ctxOf(req);
    await record(me.userId, 'password_changed', ctx, { closed });
    await this.notifier.security(me.userId, 'Пароль изменён', `Другие сеансы завершены: ${closed}. ${describe(ctx)}`);
    return { ok: true, closedSessions: closed };
  }

  // ───────── Почта и телефон ─────────
  @Post('contact') @HttpCode(200)
  async contactStart(@Me() me: AuthInfo, @Body() body: unknown) {
    const b = parse(z.object({ value: contact, password: z.string() }), body);
    await this.confirm(me.userId, b.password);
    if (b.value.kind === 'phone' && !config.smsEnabled) badRequest('Привязка телефона пока недоступна', 'sms_disabled');
    const other = await findByContact(b.value);
    if (other) conflict(other.id === me.userId ? 'Этот контакт уже привязан' : 'Этот контакт занят другим аккаунтом', 'contact_taken');
    return this.codes.start<{ userId: number }>('contact', b.value, { userId: me.userId });
  }

  @Post('contact/verify') @HttpCode(200)
  async contactVerify(@Me() me: AuthInfo, @Body() body: unknown, @Req() req: Request) {
    const b = parse(z.object({ ticket: z.string().min(20).max(64), code }), body);
    const { to, data } = await this.codes.verify<{ userId: number }>('contact', b.ticket, b.code);
    if (data.userId !== me.userId) fail(403, 'forbidden', 'Код выдан другому аккаунту');
    const before = (await userById(me.userId))!;
    const old: Contact | null = to.kind === 'email' && before.email ? { kind: 'email', value: before.email } : to.kind === 'phone' && before.phone ? { kind: 'phone', value: before.phone } : null;
    try {
      if (to.kind === 'email') await sql`update users set email = ${to.value}, email_verified_at = now() where id = ${me.userId}`;
      else await sql`update users set phone = ${to.value}, phone_verified_at = now() where id = ${me.userId}`;
    } catch (e) {
      if ((e as { code?: string }).code === '23505') conflict('Этот контакт только что занял другой аккаунт', 'contact_taken');
      throw e;
    }
    const ctx = ctxOf(req);
    await record(me.userId, old ? 'contact_changed' : 'contact_added', ctx, { kind: to.kind });
    await this.notifier.security(me.userId, old ? `${KIND_LABEL[to.kind]} изменена` : `${KIND_LABEL[to.kind]} привязана`, describe(ctx));
    // Старый адрес тоже узнаёт о смене — на случай, если аккаунт угнали
    if (old) await this.notifier.send(old, { subject: 'SHADER: контакт изменён', text: `${KIND_LABEL[to.kind]} в вашем аккаунте SHADER заменена на другую. Если это были не вы — восстановите доступ.` }).catch(() => {});
    return getMe(me.userId);
  }

  @Post('contact/remove') @HttpCode(200)
  async contactRemove(@Me() me: AuthInfo, @Body() body: unknown, @Req() req: Request) {
    const b = parse(z.object({ kind: z.enum(['email', 'phone']), password: z.string() }), body);
    const u = await this.confirm(me.userId, b.password);
    const keeps = b.kind === 'email' ? u.phone : u.email;
    if (!keeps) badRequest('Нельзя убрать единственный способ связи — сначала добавьте второй');
    if (b.kind === 'email') await sql`update users set email = null, email_verified_at = null where id = ${me.userId}`;
    else await sql`update users set phone = null, phone_verified_at = null where id = ${me.userId}`;
    const ctx = ctxOf(req);
    await record(me.userId, 'contact_removed', ctx, { kind: b.kind });
    await this.notifier.security(me.userId, `${KIND_LABEL[b.kind]} отвязана`, describe(ctx));
    return getMe(me.userId);
  }

  // ───────── Удаление аккаунта ─────────
  /** Удалить аккаунт навсегда: пароль, а при включённой 2FA — ещё и код. Данные стираются сразу. */
  @Post('delete') @HttpCode(200)
  async deleteAccount(@Me() me: AuthInfo, @Body() body: unknown, @Req() req: Request) {
    const b = parse(z.object({ password: z.string(), code: z.string().max(20).optional() }), body);
    const u = await this.confirm(me.userId, b.password);
    if (u.totp_enabled_at && !(b.code && (await this.second.check(me.userId, b.code, ctxOf(req)))))
      fail(403, 'bad_code', 'Введите код из приложения или резервный код');
    const [p] = await sql<{ avatar_key: string | null; banner_key: string | null }[]>`select avatar_key, banner_key from profiles where user_id = ${me.userId}`;
    const to = primaryContact(u);
    // Каскадом уходят профиль, сеансы, устройства, история, ключи, коды и уведомления
    await sql`delete from users where id = ${me.userId}`;
    await Promise.all([this.storage.remove(p?.avatar_key ?? null), this.storage.remove(p?.banner_key ?? null)]).catch(() => {});
    if (to)
      await this.notifier
        .send(to, { subject: 'SHADER: аккаунт удалён', text: `Аккаунт @${u.username} удалён вместе с профилем и историей входов.\n${describe(ctxOf(req))}\nЕсли это сделали не вы — напишите в поддержку SHADER.` })
        .catch(() => {});
    return { ok: true };
  }

  // ───────── Сеансы и устройства ─────────
  @Get('sessions')
  listSessions(@Me() me: AuthInfo) {
    return this.sessions.list(me.userId, me.sessionId);
  }

  @Delete('sessions/:id')
  async revokeSession(@Me() me: AuthInfo, @Param('id', ParseIntPipe) id: number, @Req() req: Request) {
    if (!(await this.sessions.revoke(me.userId, id))) notFound('Сеанс уже завершён');
    await record(me.userId, 'session_revoked', ctxOf(req), { id });
    return { ok: true };
  }

  @Post('sessions/revoke-others') @HttpCode(200)
  async revokeOthers(@Me() me: AuthInfo, @Req() req: Request) {
    const n = await this.sessions.revokeOthers(me.userId, me.sessionId);
    await record(me.userId, 'session_revoked', ctxOf(req), { others: n });
    return { ok: true, closed: n };
  }

  @Post('devices/forget') @HttpCode(200)
  async forgetDevices(@Me() me: AuthInfo, @Req() req: Request) {
    await this.sessions.forgetDevices(me.userId);
    await record(me.userId, 'devices_forgotten', ctxOf(req));
    return { ok: true };
  }

  @Get('history')
  async history(@Me() me: AuthInfo) {
    const rows = await sql<{ id: bigint; kind: string; ip: string | null; client: string; user_agent: string; detail: unknown; created_at: Date }[]>`
      select id, kind, host(ip) as ip, client, user_agent, detail, created_at from auth_events
      where user_id = ${me.userId} order by created_at desc limit 100`;
    return rows.map((r) => ({ id: num(r.id), kind: r.kind, ip: r.ip, client: r.client, userAgent: r.user_agent, detail: r.detail, at: r.created_at }));
  }

  // ───────── Двухфакторная защита (приложение-аутентификатор) ─────────
  @Post('mfa/setup') @HttpCode(200)
  async mfaSetup(@Me() me: AuthInfo) {
    const u = (await userById(me.userId))!;
    if (u.totp_enabled_at) conflict('Двухфакторная защита уже включена');
    // Один незавершённый секрет на человека: повторное открытие окна (или два запроса подряд)
    // показывает тот же ключ, и уже отсканированный QR остаётся рабочим
    const key = `mfa-setup:${me.userId}`;
    const fresh = newTotpSecret();
    const secret = (await redis.set(key, fresh, 'EX', 900, 'NX')) ? fresh : ((await redis.get(key)) ?? fresh);
    if (secret === fresh) await redis.set(key, fresh, 'EX', 900);
    const url = otpauthUrl(secret, u.username);
    return { secret, url, qr: await QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#0b0b0d', light: '#ffffff' } }) };
  }

  @Post('mfa/enable') @HttpCode(200)
  async mfaEnable(@Me() me: AuthInfo, @Body() body: unknown, @Req() req: Request) {
    const b = parse(z.object({ code: z.string().regex(/^\d{6}$/, 'Введите 6 цифр из приложения'), password: z.string() }), body);
    await this.confirm(me.userId, b.password);
    const secret = await redis.get(`mfa-setup:${me.userId}`);
    if (!secret) badRequest('Настройка устарела — начните заново');
    if (checkTotp(secret, b.code) === null) badRequest('Код не подходит. Проверьте время на телефоне и введите свежий код.', 'bad_code');
    await sql`update users set totp_secret = ${seal(secret)}, totp_enabled_at = now() where id = ${me.userId}`;
    await redis.del(`mfa-setup:${me.userId}`);
    const recovery = await this.second.newRecoveryCodes(me.userId);
    const ctx = ctxOf(req);
    await record(me.userId, 'mfa_enabled', ctx);
    await this.notifier.security(me.userId, 'Двухфакторная защита включена', describe(ctx));
    return { ok: true, recoveryCodes: recovery };
  }

  @Post('mfa/disable') @HttpCode(200)
  async mfaDisable(@Me() me: AuthInfo, @Body() body: unknown, @Req() req: Request) {
    const b = parse(z.object({ code: z.string().max(20), password: z.string() }), body);
    await this.confirm(me.userId, b.password);
    const ctx = ctxOf(req);
    if (!(await this.second.check(me.userId, b.code, ctx))) badRequest('Неверный код', 'bad_code');
    await sql`update users set totp_secret = null, totp_enabled_at = null where id = ${me.userId}`;
    await sql`delete from recovery_codes where user_id = ${me.userId}`;
    await record(me.userId, 'mfa_disabled', ctx);
    await this.notifier.security(me.userId, 'Двухфакторная защита выключена', describe(ctx));
    return { ok: true };
  }

  @Post('mfa/recovery') @HttpCode(200)
  async mfaRecovery(@Me() me: AuthInfo, @Body() body: unknown, @Req() req: Request) {
    const b = parse(z.object({ password: z.string() }), body);
    const u = await this.confirm(me.userId, b.password);
    if (!u.totp_enabled_at) badRequest('Сначала включите двухфакторную защиту');
    const codes = await this.second.newRecoveryCodes(me.userId);
    await record(me.userId, 'recovery_regenerated', ctxOf(req));
    return { recoveryCodes: codes };
  }

  // ───────── Ключи доступа ─────────
  @Get('passkeys')
  listPasskeys(@Me() me: AuthInfo) {
    return this.passkeys.list(me.userId);
  }

  @Post('passkeys/options') @HttpCode(200)
  passkeyOptions(@Me() me: AuthInfo) {
    return this.passkeys.registrationOptions(me.userId);
  }

  @Post('passkeys') @HttpCode(200)
  addPasskey(@Me() me: AuthInfo, @Body() body: unknown, @Req() req: Request) {
    return this.passkeys.register(me.userId, body, ctxOf(req));
  }

  @Delete('passkeys/:id')
  removePasskey(@Me() me: AuthInfo, @Param('id', ParseIntPipe) id: number, @Req() req: Request) {
    return this.passkeys.remove(me.userId, id, ctxOf(req));
  }

  // ───────── Уведомления ─────────
  @Get('notifications')
  async notifications(@Me() me: AuthInfo) {
    const rows = await sql<{ id: bigint; kind: string; title: string; body: string; created_at: Date; read_at: Date | null }[]>`
      select id, kind, title, body, created_at, read_at from notifications where user_id = ${me.userId} order by created_at desc limit 50`;
    const [{ unread } = { unread: 0 }] = await sql<{ unread: number }[]>`select count(*)::int as unread from notifications where user_id = ${me.userId} and read_at is null`;
    return { unread, items: rows.map((r) => ({ id: num(r.id), kind: r.kind, title: r.title, body: r.body, at: r.created_at, read: !!r.read_at })) };
  }

  @Post('notifications/read') @HttpCode(200)
  async readNotifications(@Me() me: AuthInfo) {
    await sql`update notifications set read_at = now() where user_id = ${me.userId} and read_at is null`;
    return { ok: true };
  }
}
