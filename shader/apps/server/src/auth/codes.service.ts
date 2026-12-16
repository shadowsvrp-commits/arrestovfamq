import { Injectable } from '@nestjs/common';
import { code6, randomToken, safeEqual, sha256 } from '../common/crypto.js';
import { fail } from '../common/errors.js';
import { limit } from '../common/ratelimit.js';
import { mask, type Contact } from '../common/rules.js';
import { redis } from '../db/redis.js';
import { Notifier } from '../notify/notifier.service.js';

export type Purpose = 'signup' | 'device' | 'reset' | 'contact';
type Flow<D> = { purpose: Purpose; to: Contact | null; hash: string; tries: number; sends: number; sentAt: number; data: D };

const TTL = 15 * 60;
const MAX_TRIES = 5;
const MAX_SENDS = 5;
const COOLDOWN = 60;

const SUBJECT: Record<Purpose, string> = {
  signup: 'Код для регистрации',
  device: 'Код для входа с нового устройства',
  reset: 'Код для восстановления доступа',
  contact: 'Код для подтверждения контакта',
};

/**
 * Одноразовые коды из 6 цифр: «билет» (ticket) приложение держит у себя, код приходит письмом или SMS.
 * В Redis — только хеш кода. Пять ошибок — код сгорает.
 */
@Injectable()
export class Codes {
  constructor(private notifier: Notifier) {}

  /** Начать подтверждение. to = null — «пустой» билет, который нельзя подтвердить (не выдаём, есть ли аккаунт). */
  async start<D>(purpose: Purpose, to: Contact | null, data: D) {
    const ticket = randomToken(24);
    const code = code6();
    const flow: Flow<D> = { purpose, to, hash: this.hash(ticket, code), tries: 0, sends: 1, sentAt: Date.now(), data };
    if (to) {
      await limit(`code-to:${to.value}`, 8, 3600, 'Слишком много кодов на этот адрес');
      await this.deliver(purpose, to, code);
    }
    await redis.set(this.key(ticket), JSON.stringify(flow), 'EX', TTL);
    return { ticket, sentTo: to ? mask(to) : null, resendIn: COOLDOWN };
  }

  async resend(ticket: string) {
    const flow = await this.load(ticket);
    const wait = Math.ceil((flow.sentAt + COOLDOWN * 1000 - Date.now()) / 1000);
    if (wait > 0) fail(429, 'cooldown', `Новый код можно запросить через ${wait} сек.`, { retryAfter: wait });
    if (flow.sends >= MAX_SENDS) fail(429, 'too_many_codes', 'Слишком много кодов. Начните заново через 15 минут.');
    const code = code6();
    if (flow.to) {
      await limit(`code-to:${flow.to.value}`, 8, 3600, 'Слишком много кодов на этот адрес');
      await this.deliver(flow.purpose, flow.to, code);
    }
    Object.assign(flow, { hash: this.hash(ticket, code), tries: 0, sends: flow.sends + 1, sentAt: Date.now() });
    await redis.set(this.key(ticket), JSON.stringify(flow), 'KEEPTTL');
    return { sentTo: flow.to ? mask(flow.to) : null, resendIn: COOLDOWN };
  }

  /** Проверить код. Верный — билет погашен, возвращаются данные. */
  async verify<D>(purpose: Purpose, ticket: string, code: string): Promise<{ to: Contact; data: D }> {
    const flow = await this.load<D>(ticket);
    if (flow.purpose !== purpose) fail(400, 'bad_ticket', 'Код не подходит для этого действия');
    if (!flow.to || !safeEqual(flow.hash, this.hash(ticket, code))) {
      flow.tries += 1;
      if (flow.tries >= MAX_TRIES) {
        await redis.del(this.key(ticket));
        fail(400, 'code_burned', 'Слишком много неверных попыток. Запросите новый код.');
      }
      await redis.set(this.key(ticket), JSON.stringify(flow), 'KEEPTTL');
      fail(400, 'bad_code', `Неверный код. Осталось попыток: ${MAX_TRIES - flow.tries}`);
    }
    await redis.del(this.key(ticket));
    return { to: flow.to, data: flow.data };
  }

  private async load<D>(ticket: string): Promise<Flow<D>> {
    if (typeof ticket !== 'string' || !/^[A-Za-z0-9_-]{20,64}$/.test(ticket)) fail(400, 'bad_ticket', 'Сессия подтверждения устарела. Начните заново.');
    const raw = await redis.get(this.key(ticket));
    if (!raw) fail(400, 'expired', 'Код устарел. Начните заново.');
    return JSON.parse(raw) as Flow<D>;
  }

  private key = (ticket: string) => `flow:${sha256(ticket).toString('hex')}`;
  private hash = (ticket: string, code: string) => sha256(`${ticket}:${code}`).toString('hex');

  private deliver(purpose: Purpose, to: Contact, code: string) {
    return this.notifier.send(to, {
      subject: `SHADER: ${SUBJECT[purpose]}`,
      text: `Код SHADER: ${code}\n${SUBJECT[purpose]}. Действует 15 минут. Никому его не сообщайте — сотрудники SHADER никогда не просят коды.`,
    });
  }
}
