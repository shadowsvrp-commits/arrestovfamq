import 'server-only';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { db } from './db';

// ───────── Адрес ─────────

const EMAIL_RE = /^[^\s@"<>,;:]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/;

/** Временные ящики — на них заводят «одноразовые» аккаунты. */
const DISPOSABLE = new Set([
  'mailinator.com', 'yopmail.com', 'yopmail.net', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com',
  'grr.la', '10minutemail.com', '10minutemail.net', 'temp-mail.org', 'temp-mail.io', 'tempmail.com', 'tempmail.net',
  'tempmailo.com', 'tempr.email', 'trashmail.com', 'getnada.com', 'nada.email', 'dispostable.com', 'maildrop.cc',
  'mintemail.com', 'mohmal.com', 'emailondeck.com', 'fakeinbox.com', 'throwawaymail.com', 'mailnesia.com',
  'moakt.com', 'tmail.ws', 'tmpmail.org', 'tmpmail.net', 'burnermail.io', 'spambox.us', 'inboxkitten.com',
  'emailfake.com', 'crazymailing.com', 'mailcatch.com', 'mytemp.email', 'internxt.com', 'dropmail.me',
  '1secmail.com', '1secmail.org', '1secmail.net', 'mail.tm', 'mail.gw', 'tempail.com', 'cryptogmail.com',
]);

export type ParsedEmail = { email: string; norm: string };

/**
 * Адрес для отправки и «нормальная» форма для проверки уникальности:
 * у Gmail точки и всё после «+» не важны, у остальных — только «+метка».
 */
export function parseEmail(raw: unknown): ParsedEmail | { error: string } {
  const s = String(raw ?? '').trim();
  if (!s) return { error: 'Укажите почту' };
  if (s.length > 254) return { error: 'Слишком длинный адрес' };
  const at = s.lastIndexOf('@');
  const local = s.slice(0, at);
  let domain = s.slice(at + 1).toLowerCase();
  const email = `${local}@${domain}`;
  if (at < 1 || !EMAIL_RE.test(email)) return { error: 'Похоже, в адресе ошибка' };
  if (DISPOSABLE.has(domain) || [...DISPOSABLE].some((d) => domain.endsWith(`.${d}`))) {
    return { error: 'Временную почту использовать нельзя' };
  }
  let user = local.toLowerCase().split('+')[0]!;
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') user = user.replace(/\./g, '');
  if (!user) return { error: 'Похоже, в адресе ошибка' };
  return { email, norm: `${user}@${domain}` };
}

export function maskEmail(email: string | null): string {
  if (!email) return '';
  const [u, d] = email.split('@');
  return `${u!.slice(0, 2)}${'•'.repeat(Math.max(1, Math.min(6, u!.length - 2)))}@${d}`;
}

export async function isEmailBanned(norm: string): Promise<boolean> {
  const [row] = await db()`select 1 from banned_emails where email_norm = ${norm}`;
  return !!row;
}

/** Почта свободна и не заблокирована? exceptUserId — свой же аккаунт при смене почты. */
export async function emailProblem(e: ParsedEmail, exceptUserId: number | null): Promise<string | null> {
  if (await isEmailBanned(e.norm)) return 'Эта почта заблокирована';
  const [taken] = await db()`
    select 1 from users where email_norm = ${e.norm} and (${exceptUserId}::bigint is null or id <> ${exceptUserId})`;
  return taken ? 'К этой почте уже привязан другой аккаунт' : null;
}

// ───────── Секрет для хранения пароля почты ─────────

function key(): Buffer | null {
  const s = process.env.APP_SECRET;
  return s && s.length >= 32 ? createHash('sha256').update(s).digest() : null;
}

/** Задан ли APP_SECRET: без него пароль почты хранить нельзя. */
export const hasAppSecret = () => key() !== null;

export function encryptSecret(plain: string): string | null {
  const k = key();
  if (!k) return null;
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', k, iv);
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), body.toString('base64url')].join('.');
}

export function decryptSecret(box: string): string | null {
  const k = key();
  const [v, iv, tag, body] = box.split('.');
  if (!k || v !== 'v1' || !iv || !tag || !body) return null;
  try {
    const d = createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64url'));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}

// ───────── Настройки отправки ─────────

export type MailSettings = { host: string; port: number; user: string; from: string; hasPass: boolean };

export async function getMailSettings(): Promise<MailSettings> {
  const rows = await db()<{ key: string; value: string }[]>`
    select key, value from settings where key in ('mail_host', 'mail_port', 'mail_user', 'mail_from', 'mail_pass')`;
  const m = new Map(rows.map((r) => [r.key, r.value]));
  return {
    host: m.get('mail_host') ?? '',
    port: Number(m.get('mail_port') ?? 465) || 465,
    user: m.get('mail_user') ?? '',
    from: m.get('mail_from') ?? '',
    hasPass: m.has('mail_pass'),
  };
}

const devDir = () => process.env.MAIL_DEV_DIR || '';

/** Можно ли отправлять коды. Если нет — почта привязывается без подтверждения. */
export async function mailReady(): Promise<boolean> {
  if (devDir()) return true;
  const s = await getMailSettings();
  return !!(s.host && s.user && s.hasPass && key());
}

export async function sendMail(to: string, subject: string, text: string): Promise<void> {
  if (devDir()) {
    await mkdir(devDir(), { recursive: true });
    await writeFile(path.join(devDir(), `${Date.now()}-${randomInt(1e6)}.json`), JSON.stringify({ to, subject, text }));
    return;
  }
  const s = await getMailSettings();
  const [row] = await db()<{ value: string }[]>`select value from settings where key = 'mail_pass'`;
  const pass = row ? decryptSecret(row.value) : null;
  if (!s.host || !s.user || !pass) throw new Error('Почта не настроена');
  const transport = nodemailer.createTransport({
    host: s.host,
    port: s.port,
    secure: s.port === 465,
    auth: { user: s.user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  await transport.sendMail({ from: s.from || s.user, to, subject, text });
}

// ───────── Коды подтверждения ─────────

const CODE_TTL_MIN = 15;
export const CODE_MAX_TRIES = 5;

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export type CodeTarget =
  | { purpose: 'register'; email: ParsedEmail; nick: string; passwordHash: string }
  | { purpose: 'bind'; email: ParsedEmail; userId: number };

/** Создаёт код, отправляет письмо и возвращает токен, по которому код потом проверяется. */
export async function issueCode(t: CodeTarget): Promise<string> {
  const token = randomBytes(24).toString('base64url');
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const tokenHash = sha(token);
  await db()`
    insert into email_codes (token_hash, purpose, email, email_norm, user_id, nick, password_hash, code_hash, expires_at)
    values (${tokenHash}, ${t.purpose}, ${t.email.email}, ${t.email.norm},
            ${t.purpose === 'bind' ? t.userId : null}, ${t.purpose === 'register' ? t.nick : null},
            ${t.purpose === 'register' ? t.passwordHash : null}, ${sha(`${tokenHash}:${code}`)},
            now() + make_interval(mins => ${CODE_TTL_MIN}))`;
  const who = t.purpose === 'register' ? `регистрации аккаунта ${t.nick}` : 'привязки почты к аккаунту';
  try {
    await sendMail(
      t.email.email,
      `Код Arrestov: ${code}`,
      `Ваш код для ${who} на сайте семьи Arrestov: ${code}\n\nКод действует ${CODE_TTL_MIN} минут. Если это были не вы — просто удалите письмо.`,
    );
  } catch (e) {
    await db()`delete from email_codes where token_hash = ${tokenHash}`;
    throw e;
  }
  return token;
}

export type CodeRow = {
  id: number; purpose: 'register' | 'bind'; email: string; email_norm: string;
  user_id: number | null; nick: string | null; password_hash: string | null;
};

/** Проверяет код. Ошибка — строка для человека. Удачный код сразу гасится. */
export async function checkCode(token: unknown, code: unknown): Promise<CodeRow | { error: string }> {
  const t = String(token ?? '');
  const c = String(code ?? '').replace(/\D/g, '');
  if (!/^[A-Za-z0-9_-]{32}$/.test(t)) return { error: 'Запросите код заново' };
  const tokenHash = sha(t);
  const [row] = await db()<(CodeRow & { code_hash: string; attempts: number; expired: boolean })[]>`
    select id, purpose, email, email_norm, user_id, nick, password_hash, code_hash, attempts, expires_at < now() as expired
    from email_codes where token_hash = ${tokenHash}`;
  if (!row || row.expired) return { error: 'Код устарел — запросите новый' };
  if (row.attempts >= CODE_MAX_TRIES) return { error: 'Слишком много неверных попыток — запросите новый код' };
  if (c.length !== 6 || sha(`${tokenHash}:${c}`) !== row.code_hash) {
    await db()`update email_codes set attempts = attempts + 1 where id = ${row.id}`;
    const left = CODE_MAX_TRIES - row.attempts - 1;
    return { error: left > 0 ? `Неверный код. Осталось попыток: ${left}` : 'Неверный код. Запросите новый' };
  }
  await db()`delete from email_codes where id = ${row.id}`;
  await db()`delete from email_codes where expires_at < now() - interval '1 day'`;
  return row;
}
