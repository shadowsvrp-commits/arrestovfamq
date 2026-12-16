import { Injectable } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import type { Ctx } from '../common/client.js';
import { sha256, unseal } from '../common/crypto.js';
import { sql } from '../db/db.js';
import { redis } from '../db/redis.js';
import { Notifier } from '../notify/notifier.service.js';
import { record } from './events.js';
import { checkTotp } from './totp.js';

/** Второй фактор: код из приложения-аутентификатора или одноразовый резервный код. */
@Injectable()
export class SecondFactor {
  constructor(private notifier: Notifier) {}

  async check(userId: number, raw: string, ctx: Ctx) {
    const code = raw.replace(/[\s]/g, '');
    if (/^\d{6}$/.test(code)) return this.checkTotp(userId, code);
    if (/^[a-z0-9]{4}-?[a-z0-9]{4}$/i.test(code)) return this.useRecovery(userId, code, ctx);
    return false;
  }

  private async checkTotp(userId: number, code: string) {
    const [u] = await sql<{ totp_secret: string | null }[]>`select totp_secret from users where id = ${userId} and totp_enabled_at is not null`;
    if (!u?.totp_secret) return false;
    const step = checkTotp(unseal(u.totp_secret), code);
    if (step === null) return false;
    // Один и тот же код дважды не принимаем (перехват и повтор)
    const last = Number((await redis.get(`totp-step:${userId}`)) ?? -1);
    if (step <= last) return false;
    await redis.set(`totp-step:${userId}`, String(step), 'EX', 120);
    return true;
  }

  private async useRecovery(userId: number, code: string, ctx: Ctx) {
    const norm = code.toLowerCase().replace('-', '');
    const used = await sql`
      update recovery_codes set used_at = now()
      where user_id = ${userId} and code_hash = ${sha256(norm)} and used_at is null returning 1`;
    if (!used.length) return false;
    const [{ left } = { left: 0 }] = await sql<{ left: number }[]>`select count(*)::int as left from recovery_codes where user_id = ${userId} and used_at is null`;
    await record(userId, 'recovery_used', ctx, { left });
    await this.notifier.security(userId, 'Использован резервный код', `Для входа применили резервный код. Осталось кодов: ${left}.`);
    return true;
  }

  /** 10 новых резервных кодов вида abcd-2345; старые перестают действовать. Показываются один раз. */
  async newRecoveryCodes(userId: number) {
    const ALPH = 'abcdefghjkmnpqrstuvwxyz23456789';
    const codes = Array.from({ length: 10 }, () => {
      const s = Array.from({ length: 8 }, () => ALPH[randomInt(0, ALPH.length)]).join('');
      return `${s.slice(0, 4)}-${s.slice(4)}`;
    });
    await sql.begin(async (tx) => {
      await tx`delete from recovery_codes where user_id = ${userId}`;
      for (const c of codes) await tx`insert into recovery_codes (user_id, code_hash) values (${userId}, ${sha256(c.replace('-', ''))})`;
    });
    return codes;
  }
}
