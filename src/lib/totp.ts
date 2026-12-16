import 'server-only';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

// TOTP по RFC 6238 (как в SHADER): 6 цифр, шаг 30 секунд, допускаем соседний шаг —
// часы на телефоне могут спешить или отставать.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

function unbase32(s: string): Buffer {
  const clean = s.replace(/[\s=]/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) throw new Error('bad base32');
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export const newTotpSecret = () => base32(randomBytes(20));

export function totpAt(secret: string, step: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', unbase32(secret)).update(msg).digest();
  const off = h[h.length - 1]! & 15;
  const bin = ((h[off]! & 0x7f) << 24) | (h[off + 1]! << 16) | (h[off + 2]! << 8) | h[off + 3]!;
  return String(bin % 1_000_000).padStart(6, '0');
}

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Номер шага, на котором код верен, или null. */
export function checkTotp(secret: string, code: string, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const step = Math.floor(now / 30_000);
  for (const s of [step, step - 1, step + 1]) if (same(totpAt(secret, s), code)) return s;
  return null;
}

export const otpauthUrl = (secret: string, account: string) =>
  `otpauth://totp/${encodeURIComponent(`Arrestov:${account}`)}?secret=${secret}&issuer=Arrestov&algorithm=SHA1&digits=6&period=30`;

// ───────── Резервные коды ─────────

const RC_ALPH = 'abcdefghjkmnpqrstuvwxyz23456789';

/** 10 одноразовых кодов вида abcd-2345. */
export function newRecoveryCodes(): string[] {
  return Array.from({ length: 10 }, () => {
    const s = Array.from({ length: 8 }, () => RC_ALPH[randomInt(0, RC_ALPH.length)]).join('');
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
}

export const normRecovery = (code: string) => code.toLowerCase().replace(/[\s-]/g, '');
export const isRecoveryShape = (code: string) => /^[a-z0-9]{8}$/.test(normRecovery(code));
export const hashRecovery = (code: string) => createHash('sha256').update(normRecovery(code)).digest('hex');
