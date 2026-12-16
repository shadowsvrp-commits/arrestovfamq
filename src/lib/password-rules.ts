// Правила пароля — общие для сервера и подсказки в форме (как в SHADER).
// Сервер проверяет всегда; подсказка в браузере только помогает придумать пароль заранее.

const COMMON = new Set([
  'iloveyou', 'q1w2e3r4', '1q2w3e4r', '1q2w3e4r5t', 'zaq12wsx', 'qazwsxedc', 'qwe123qwe', 'gfhjkm', 'gfhjkm123', 'abc12345',
]);
const BASES = [
  'qwerty', 'qwertyu', 'qwertyui', 'qwertyuiop', 'asdf', 'asdfgh', 'asdfghjk', 'asdfghjkl', 'zxcvbn', 'zxcvbnm', 'qazwsx',
  'password', 'passw', 'pass', 'passwd', 'admin', 'administrator', 'welcome', 'letmein', 'monkey', 'dragon', 'football',
  'baseball', 'superman', 'batman', 'shadow', 'shadows', 'shader', 'sunshine', 'princess', 'master', 'iloveyou', 'abc',
  'abcd', 'abcdef', 'qwe', 'qwer', 'login', 'test', 'user', 'secret', 'arrestov', 'arestov', 'majestic', 'gta', 'gtarp',
  'йцукен', 'йцукенг', 'йцукенгш', 'пароль', 'любовь', 'привет',
];
const SEQUENCES = ['0123456789', '9876543210', 'abcdefghijklmnopqrstuvwxyz', 'qwertyuiopasdfghjklzxcvbnm'];

/** Слишком предсказуемый пароль: частая основа с цифрами и знаками, одни цифры, ряд подряд, повтор. */
export function weakPassword(p: string): boolean {
  const s = p.toLowerCase();
  if (COMMON.has(s)) return true;
  if (/^\d+$/.test(s) && s.length < 12) return true;
  if (SEQUENCES.some((q) => q.includes(s))) return true;
  const core = s
    .replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')
    .replace(/[@4]/g, 'a')
    .replace(/0/g, 'o')
    .replace(/[1!]/g, 'i')
    .replace(/3/g, 'e')
    .replace(/\$/g, 's');
  if (!core) return s.length < 12 || /^(.{1,4})\1+$/.test(s);
  if (BASES.includes(core) || BASES.includes(core.replace(/o/g, '0'))) return true;
  return /^(.{1,4})\1+$/.test(s);
}

/** Текст ошибки или null, если пароль подходит. */
export function passwordProblem(password: string, nick: string): string | null {
  if (password.length < 8) return 'Пароль — минимум 8 символов';
  if (password.length > 128) return 'Пароль слишком длинный';
  const n = nick.trim().toLowerCase();
  if (n.length >= 3) {
    const p = password.toLowerCase();
    // Ник целиком или его части (Ivan_Arrestov → ivan, arrestov)
    const parts = [n, ...n.split('_').filter((x) => x.length >= 4)];
    if (parts.some((x) => p.includes(x))) return 'Пароль не должен содержать ник';
  }
  if (new Set(password).size < 4) return 'Пароль слишком простой';
  if (weakPassword(password)) return 'Такой пароль легко подобрать — придумайте менее предсказуемый';
  return null;
}

/** Оценка для полоски надёжности: 0 — не подходит, 1 — слабый, 2 — средний, 3 — хороший, 4 — отличный. */
export function passwordScore(password: string, nick = ''): 0 | 1 | 2 | 3 | 4 {
  if (!password) return 0;
  if (passwordProblem(password, nick)) return password.length >= 8 ? 1 : 0;
  const kinds = [/[a-zа-яё]/, /[A-ZА-ЯЁ]/, /\d/, /[^\p{L}\d]/u].filter((r) => r.test(password)).length;
  const points = (password.length >= 12 ? 2 : password.length >= 10 ? 1 : 0) + (kinds >= 3 ? 2 : kinds === 2 ? 1 : 0);
  return points >= 4 ? 4 : points >= 2 ? 3 : 2;
}

export const SCORE_LABEL = ['', 'слабый', 'средний', 'хороший', 'отличный'] as const;
