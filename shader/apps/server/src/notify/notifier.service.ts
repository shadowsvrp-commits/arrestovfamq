import { Injectable, Logger } from '@nestjs/common';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import nodemailer, { type Transporter } from 'nodemailer';
import { config } from '../config.js';
import type { Contact } from '../common/rules.js';
import { randomToken } from '../common/crypto.js';
import { sql } from '../db/db.js';

export type Letter = { subject: string; text: string };

/** Письма, SMS и уведомления в приложении. Без настроек почты пишет в папку OUTBOX_DIR (разработка). */
@Injectable()
export class Notifier {
  private log = new Logger('Notifier');
  private mail: Transporter | null = config.SMTP_URL ? nodemailer.createTransport(config.SMTP_URL) : null;

  async send(to: Contact, letter: Letter) {
    if (config.OUTBOX_DIR) {
      mkdirSync(config.OUTBOX_DIR, { recursive: true });
      const file = join(config.OUTBOX_DIR, `${Date.now()}-${randomToken(4)}.json`);
      writeFileSync(file, JSON.stringify({ to: to.value, kind: to.kind, ...letter }, null, 2));
      if (config.NODE_ENV === 'development') this.log.log(`→ ${to.value}: ${letter.subject} — ${letter.text.split('\n')[0]}`);
      return;
    }
    if (to.kind === 'email') {
      if (!this.mail) throw new Error('Почта не настроена (SMTP_URL)');
      await this.mail.sendMail({ from: config.MAIL_FROM, to: to.value, subject: letter.subject, text: letter.text });
      return;
    }
    if (!config.SMSRU_API_ID) throw new Error('SMS не настроены (SMSRU_API_ID)');
    const url = new URL('https://sms.ru/sms/send');
    url.search = new URLSearchParams({ api_id: config.SMSRU_API_ID, to: to.value.replace('+', ''), msg: letter.text.split('\n')[0] ?? '', json: '1' }).toString();
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const j = (await r.json().catch(() => null)) as { status?: string } | null;
    if (!r.ok || j?.status !== 'OK') throw new Error('SMS не отправлено');
  }

  /** Запись в «Уведомления» внутри приложения. */
  async inApp(userId: number, kind: string, title: string, body = '', data: Record<string, unknown> = {}) {
    await sql`insert into notifications (user_id, kind, title, body, data) values (${userId}, ${kind}, ${title}, ${body}, ${sql.json(data as never)})`;
  }

  /** Важное по безопасности: уведомление в приложении и письмо (или SMS) на основной контакт. */
  async security(userId: number, title: string, body: string) {
    await this.inApp(userId, 'security', title, body);
    const [u] = await sql<{ email: string | null; phone: string | null }[]>`select email, phone from users where id = ${userId}`;
    const to: Contact | null = u?.email ? { kind: 'email', value: u.email } : u?.phone ? { kind: 'phone', value: u.phone } : null;
    if (!to) return;
    await this.send(to, { subject: `SHADER: ${title}`, text: `${title}. ${body}\n\nЕсли это были не вы — откройте SHADER → Настройки → Безопасность, завершите чужие сеансы и смените пароль.` }).catch((e) =>
      this.log.warn(`не удалось отправить предупреждение: ${(e as Error).message}`),
    );
  }
}
