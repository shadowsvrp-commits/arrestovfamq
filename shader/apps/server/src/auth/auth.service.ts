import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { Ctx } from '../common/client.js';
import { burnTime, checkPassword, hashPassword, randomToken, sha256 } from '../common/crypto.js';
import { badRequest, conflict, fail } from '../common/errors.js';
import { limit } from '../common/ratelimit.js';
import { code, contact, displayName, mask, password, username, type Contact } from '../common/rules.js';
import { parse } from '../common/validate.js';
import { config } from '../config.js';
import { num, sql } from '../db/db.js';
import { redis } from '../db/redis.js';
import { Notifier } from '../notify/notifier.service.js';
import { findByContact, findByLogin, getMe, primaryContact } from '../users/repo.js';
import { Codes } from './codes.service.js';
import { record } from './events.js';
import { SecondFactor } from './second-factor.service.js';
import { Sessions } from './sessions.service.js';

type Signup = { username: string; displayName: string; passwordHash: string };
type MfaPending = { userId: number; deviceToken?: string; tries: number };
const ticket = z.string({ error: 'Начните заново' }).min(20).max(64);
const deviceToken = z.string().max(100).optional();

export function describe(ctx: Ctx) {
  const when = new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', dateStyle: 'short', timeStyle: 'short' });
  return `${ctx.client || 'Неизвестное приложение'}, IP ${ctx.ip ?? 'не определён'}, ${when} (МСК)`;
}

@Injectable()
export class AuthService {
  constructor(
    private codes: Codes,
    private sessions: Sessions,
    private notifier: Notifier,
    private second: SecondFactor,
  ) {}

  // ───────── Регистрация ─────────

  async registerStart(body: unknown, ctx: Ctx) {
    await limit(`reg-ip:${ctx.ip}`, 10, 3600, 'Слишком много регистраций с этого адреса');
    const b = parse(z.object({ username, displayName, contact, password }), body);
    if (b.contact.kind === 'phone' && !config.smsEnabled) badRequest('Регистрация по номеру телефона пока недоступна — укажите почту', 'sms_disabled');
    if (b.password.toLowerCase().includes(b.username.toLowerCase())) badRequest('Пароль не должен содержать имя пользователя');
    await this.ensureFree(b.username, b.contact);
    const passwordHash = await hashPassword(b.password);
    return this.codes.start<Signup>('signup', b.contact, { username: b.username, displayName: b.displayName, passwordHash });
  }

  async registerVerify(body: unknown, ctx: Ctx) {
    const b = parse(z.object({ ticket, code }), body);
    const { to, data } = await this.codes.verify<Signup>('signup', b.ticket, b.code);
    await this.ensureFree(data.username, to);
    let userId: number;
    try {
      userId = await sql.begin(async (tx) => {
        const email = to.kind === 'email' ? to.value : null;
        const phone = to.kind === 'phone' ? to.value : null;
        const [u] = await tx<{ id: bigint }[]>`
          insert into users (username, display_name, email, email_verified_at, phone, phone_verified_at, password_hash)
          values (${data.username}, ${data.displayName}, ${email}, ${email ? new Date() : null}, ${phone}, ${phone ? new Date() : null}, ${data.passwordHash})
          returning id`;
        const id = num(u!.id);
        await tx`insert into profiles (user_id) values (${id})`;
        // До версии 1.0 каждый новый участник получает значок «Первая волна»
        await tx`insert into user_badges (user_id, badge) values (${id}, 'early')`;
        return id;
      });
    } catch (e) {
      if ((e as { code?: string }).code === '23505') conflict('Имя пользователя или контакт только что заняли. Начните заново.', 'taken');
      throw e;
    }
    await record(userId, 'register', ctx);
    return this.finish(userId, ctx, null, { fresh: true });
  }

  private async ensureFree(name: string, c: Contact) {
    const [row] = await sql<{ name_taken: boolean; contact_taken: boolean }[]>`
      select exists (select 1 from users where username = ${name}) as name_taken,
             exists (select 1 from users where ${c.kind === 'email' ? sql`email = ${c.value}` : sql`phone = ${c.value}`}) as contact_taken`;
    if (row?.name_taken) conflict('Это имя пользователя уже занято', 'username_taken');
    if (row?.contact_taken) conflict(c.kind === 'email' ? 'На эту почту уже есть аккаунт — войдите или восстановите доступ' : 'На этот номер уже есть аккаунт — войдите или восстановите доступ', 'contact_taken');
  }

  // ───────── Вход ─────────

  async login(body: unknown, ctx: Ctx) {
    const b = parse(z.object({ login: z.string({ error: 'Введите почту, телефон или имя' }).trim().min(1, 'Введите почту, телефон или имя').max(254), password: z.string({ error: 'Введите пароль' }).min(1, 'Введите пароль').max(128), deviceToken }), body);
    await limit(`login-ip:${ctx.ip}`, 30, 900, 'Слишком много попыток входа');
    await limit(`login-id:${b.login.toLowerCase()}`, 10, 900, 'Слишком много попыток входа в этот аккаунт');
    const user = await findByLogin(b.login);
    if (!user) {
      await burnTime(b.password);
      fail(401, 'bad_credentials', 'Неверный логин или пароль');
    }
    if (!(await checkPassword(user.password_hash, b.password))) {
      await record(user.id, 'login_failed', ctx);
      await this.warnFailures(user.id);
      fail(401, 'bad_credentials', 'Неверный логин или пароль');
    }
    if (user.disabled_at) fail(403, 'disabled', 'Аккаунт заблокирован');

    if (user.totp_enabled_at) {
      const t = randomToken(24);
      await redis.set(this.mfaKey(t), JSON.stringify({ userId: user.id, deviceToken: b.deviceToken, tries: 0 } satisfies MfaPending), 'EX', 300);
      return { step: 'mfa' as const, ticket: t };
    }
    const deviceId = await this.sessions.trustedDevice(user.id, b.deviceToken);
    if (deviceId) return this.finish(user.id, ctx, deviceId);
    // Новое устройство: подтверждаем кодом на почту или телефон
    const r = await this.codes.start('device', primaryContact(user), { userId: user.id });
    return { step: 'device' as const, ...r };
  }

  async loginMfa(body: unknown, ctx: Ctx) {
    const b = parse(z.object({ ticket, code: z.string({ error: 'Введите код' }).max(20) }), body);
    const key = this.mfaKey(b.ticket);
    const raw = await redis.get(key);
    if (!raw) fail(400, 'expired', 'Время на ввод кода истекло. Войдите заново.');
    const st = JSON.parse(raw) as MfaPending;
    if (!(await this.second.check(st.userId, b.code, ctx))) {
      st.tries += 1;
      await record(st.userId, 'mfa_failed', ctx);
      if (st.tries >= 5) {
        await redis.del(key);
        fail(400, 'code_burned', 'Слишком много неверных кодов. Войдите заново.');
      }
      await redis.set(key, JSON.stringify(st), 'KEEPTTL');
      fail(400, 'bad_code', `Неверный код. Осталось попыток: ${5 - st.tries}`);
    }
    await redis.del(key);
    // Второй фактор пройден — устройство подтверждено им же
    return this.finish(st.userId, ctx, await this.sessions.trustedDevice(st.userId, st.deviceToken));
  }

  async loginDevice(body: unknown, ctx: Ctx) {
    const b = parse(z.object({ ticket, code }), body);
    const { data } = await this.codes.verify<{ userId: number }>('device', b.ticket, b.code);
    return this.finish(data.userId, ctx, null);
  }

  resend(body: unknown) {
    const b = parse(z.object({ ticket }), body);
    return this.codes.resend(b.ticket);
  }

  /** Выдать сеанс. Новое устройство становится доверенным, а владельцу уходит предупреждение. */
  async finish(userId: number, ctx: Ctx, deviceId: number | null, opts: { fresh?: boolean; passkey?: boolean } = {}) {
    let newDevice: string | undefined;
    if (!deviceId) {
      const d = await this.sessions.trustDevice(userId, ctx);
      deviceId = d.deviceId;
      newDevice = d.deviceToken;
      if (!opts.fresh) {
        await record(userId, 'new_device', ctx);
        await this.notifier.security(userId, 'Вход с нового устройства', describe(ctx));
      }
    }
    const { token } = await this.sessions.issue(userId, ctx, deviceId);
    if (!opts.fresh) await record(userId, opts.passkey ? 'login_passkey' : 'login', ctx);
    return { step: 'done' as const, token, deviceToken: newDevice, me: await getMe(userId) };
  }

  private mfaKey = (t: string) => `mfa:${sha256(t).toString('hex')}`;

  private async warnFailures(userId: number) {
    const [r] = await sql<{ n: number }[]>`
      select count(*)::int as n from auth_events where user_id = ${userId} and kind = 'login_failed' and created_at > now() - interval '15 minutes'`;
    if ((r?.n ?? 0) < 5) return;
    if (!(await redis.set(`warned-fail:${userId}`, '1', 'EX', 3600, 'NX'))) return;
    await this.notifier.security(userId, 'Несколько неудачных попыток входа', 'Кто-то несколько раз ввёл неверный пароль от вашего аккаунта.');
  }

  // ───────── Восстановление ─────────

  async resetStart(body: unknown, ctx: Ctx) {
    await limit(`reset-ip:${ctx.ip}`, 10, 3600, 'Слишком много запросов на восстановление');
    const b = parse(z.object({ contact }), body);
    const user = await findByContact(b.contact);
    // Ответ одинаковый, есть аккаунт или нет: так не узнать, кто зарегистрирован
    const r = await this.codes.start('reset', user && !user.disabled_at ? b.contact : null, { userId: user?.id ?? 0 });
    return { ...r, sentTo: mask(b.contact) };
  }

  async resetVerify(body: unknown, ctx: Ctx) {
    const b = parse(z.object({ ticket, code, password }), body);
    const { data } = await this.codes.verify<{ userId: number }>('reset', b.ticket, b.code);
    const hash = await hashPassword(b.password);
    await sql`update users set password_hash = ${hash}, password_changed_at = now() where id = ${data.userId}`;
    // Все входы, включая чужие, закрываются
    await this.sessions.revokeOthers(data.userId, null);
    await record(data.userId, 'password_reset', ctx);
    await this.notifier.security(data.userId, 'Пароль восстановлен', `Пароль сменили через код восстановления. Все сеансы завершены. ${describe(ctx)}`);
    return { ok: true };
  }

  async logout(sessionId: number, userId: number, ctx: Ctx) {
    await this.sessions.revoke(userId, sessionId);
    await record(userId, 'logout', ctx);
    return { ok: true };
  }
}
