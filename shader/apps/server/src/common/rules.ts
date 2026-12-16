import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { z } from 'zod';
import { oneLine } from './validate.js';

const RESERVED = new Set(['admin', 'administrator', 'root', 'system', 'support', 'help', 'shader', 'shadows', 'moderator', 'mod', 'staff', 'official', 'security', 'null', 'undefined', 'me']);
// Частые пароли и их «основы»: qwerty12, Password!, йцукен2024 и т. п. не принимаем
const COMMON = new Set(['iloveyou', 'q1w2e3r4', '1q2w3e4r', '1q2w3e4r5t', 'zaq12wsx', 'qazwsxedc', 'qwe123qwe', 'gfhjkm', 'gfhjkm123', 'abc12345']);
const BASES = ['qwerty', 'qwertyu', 'qwertyui', 'qwertyuiop', 'asdf', 'asdfgh', 'asdfghjk', 'asdfghjkl', 'zxcvbn', 'zxcvbnm', 'qazwsx', 'password', 'passw', 'pass', 'passwd', 'admin', 'administrator', 'welcome', 'letmein', 'monkey', 'dragon', 'football', 'baseball', 'superman', 'batman', 'shadow', 'shader', 'sunshine', 'princess', 'master', 'iloveyou', 'abc', 'abcd', 'abcdef', 'qwe', 'qwer', 'login', 'test', 'user', 'secret', 'йцукен', 'йцукенг', 'йцукенгш', 'пароль', 'любовь', 'привет'];
const SEQUENCES = ['0123456789', '9876543210', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiopasdfghjklzxcvbnm'];

/** Слишком предсказуемый пароль: частая основа с цифрами/знаками, одни цифры, ряд подряд. */
export function weakPassword(p: string) {
  const s = p.toLowerCase();
  if (COMMON.has(s)) return true;
  if (/^\d+$/.test(s) && s.length < 12) return true;
  if (SEQUENCES.some((q) => q.includes(s))) return true;
  const core = s.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '').replace(/[@4]/g, 'a').replace(/0/g, 'o').replace(/[1!]/g, 'i').replace(/3/g, 'e').replace(/\$/g, 's');
  if (!core) return s.length < 12 || /^(.{1,4})\1+$/.test(s);
  if (BASES.includes(core) || BASES.includes(core.replace(/o/g, '0'))) return true;
  // Повтор короткого куска: abcabcabc, qweqweqwe
  return /^(.{1,4})\1+$/.test(s);
}

export const username = z
  .string({ error: 'Введите имя пользователя' })
  .trim()
  .min(3, 'Имя пользователя — от 3 символов')
  .max(32, 'Имя пользователя — до 32 символов')
  .regex(/^[A-Za-z0-9_.]+$/, 'В имени пользователя только латиница, цифры, «_» и «.»')
  .refine((s) => !s.startsWith('.') && !s.endsWith('.') && !s.includes('..'), 'Точка не может стоять в начале, в конце или дважды подряд')
  .refine((s) => !RESERVED.has(s.toLowerCase()), 'Это имя занято системой');

export const displayName = z
  .string({ error: 'Введите отображаемое имя' })
  .transform(oneLine)
  .pipe(z.string().min(1, 'Введите отображаемое имя').max(32, 'Отображаемое имя — до 32 символов'));

export const password = z
  .string({ error: 'Введите пароль' })
  .min(8, 'Пароль — от 8 символов')
  .max(128, 'Пароль — до 128 символов')
  .refine((p) => !weakPassword(p), 'Такой пароль легко подобрать — придумайте менее предсказуемый')
  .refine((p) => new Set(p).size >= 4, 'Пароль слишком простой');

export type Contact = { kind: 'email' | 'phone'; value: string };

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
/** Почта или телефон из одного поля. Телефон — в международном виде (+7…), без «+» считаем российским. */
export function toContact(raw: string): Contact | null {
  const s = raw.trim();
  if (s.includes('@')) return EMAIL.test(s) && s.length <= 254 ? { kind: 'email', value: s.toLowerCase() } : null;
  if (!/^[+0-9()\-\s]{7,24}$/.test(s)) return null;
  const p = parsePhoneNumberFromString(s, 'RU');
  return p?.isValid() ? { kind: 'phone', value: p.number } : null;
}

export const contact = z
  .string({ error: 'Укажите почту или телефон' })
  .transform((s, ctx) => {
    const c = toContact(s);
    if (!c) {
      ctx.addIssue({ code: 'custom', message: 'Не похоже на почту или номер телефона' });
      return z.NEVER;
    }
    return c;
  });

/** Показать адрес не целиком: s***@mail.ru, +7 *** ***-**-45 */
export function mask(c: Contact) {
  if (c.kind === 'email') {
    const [name = '', host = ''] = c.value.split('@');
    return `${name.slice(0, 1)}${'*'.repeat(Math.max(2, Math.min(6, name.length - 1)))}@${host}`;
  }
  return `${c.value.slice(0, 2)} *** ***-**-${c.value.slice(-2)}`;
}

export const code = z
  .string({ error: 'Введите код' })
  .transform((s) => s.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^[0-9A-Za-z]{6,12}$/, 'Код — это 6 цифр'));
