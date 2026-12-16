import { hash, verify } from '@node-rs/argon2';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest();
export const code6 = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

export function safeEqual(a: Buffer | string, b: Buffer | string) {
  const x = Buffer.isBuffer(a) ? a : Buffer.from(a);
  const y = Buffer.isBuffer(b) ? b : Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// Argon2id с параметрами OWASP (19 МиБ, 2 прохода)
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
export const hashPassword = (p: string) => hash(p, ARGON);
export const checkPassword = (h: string, p: string) => verify(h, p).catch(() => false);
/** Хеш-пустышка: если пользователя нет, всё равно тратим время на проверку — по времени ответа не узнать, есть ли аккаунт. */
let dummy: Promise<string> | null = null;
export async function burnTime(p: string) {
  dummy ??= hashPassword(randomToken(12));
  await checkPassword(await dummy, p);
}

// AES-256-GCM для секретов 2FA. Ключ выводится из APP_SECRET.
const key = createHmac('sha256', config.secret).update('shader/totp-v1').digest();
export function seal(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `v1.${iv.toString('base64url')}.${body.toString('base64url')}.${c.getAuthTag().toString('base64url')}`;
}
export function unseal(sealed: string) {
  const [v, iv, body, tag] = sealed.split('.');
  if (v !== 'v1' || !iv || !body || !tag) throw new Error('bad sealed value');
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8');
}
