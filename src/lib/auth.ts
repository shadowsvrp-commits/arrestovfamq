import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { db } from './db';
import { isRole, type Role } from './roles';
import { reqInfo, type ReqInfo } from './security';
import { isStaffLevel, type StaffLevel } from './staff';
import { imageUrl } from './storage';
import { isFrame, type Frame } from './types';
import { levelInfo } from './xp';

const PROD = process.env.NODE_ENV === 'production';
/** Активный аккаунт. */
const COOKIE = PROD ? '__Host-arrestov' : 'arrestov_session';
/** Другие аккаунты, сохранённые на этом устройстве (их сессии, через точку). */
const SAVED_COOKIE = PROD ? '__Host-arrestov-saved' : 'arrestov_saved';
/** Сессия живёт 30 дней с последнего захода и продлевается сама. */
const SESSION_DAYS = 30;
const EXTEND_WHEN_LEFT_DAYS = 20;
/** Cookie хранится долго; живая ли сессия — решает база. */
const COOKIE_DAYS = 400;
export const MAX_SAVED = 5;

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export type CurrentUser = {
  id: number;
  nick: string;
  role: Role;
  staffLevel: StaffLevel;
  canPublishVideo: boolean;
  email: string | null;
  emailVerified: boolean;
  avatar: string | null;
  frame: Frame;
};

export type SavedAccount = { id: number; nick: string; role: Role; level: number };

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

const BASE_COOKIE = { httpOnly: true, secure: PROD, sameSite: 'lax' as const, path: '/' };
const cookieOptions = () => ({ ...BASE_COOKIE, expires: new Date(Date.now() + COOKIE_DAYS * 86400_000) });

/**
 * Удаляем cookie с теми же флагами, с какими ставили: браузер не даст стереть
 * cookie «__Host-…» ответом без Secure, и старый токен остался бы.
 */
async function clearCookie(name: string) {
  (await cookies()).set(name, '', { ...BASE_COOKIE, expires: new Date(0) });
}

async function readToken(): Promise<string | null> {
  const t = (await cookies()).get(COOKIE)?.value;
  return t && TOKEN_RE.test(t) ? t : null;
}

async function readSaved(): Promise<string[]> {
  const raw = (await cookies()).get(SAVED_COOKIE)?.value ?? '';
  return [...new Set(raw.split('.').filter((t) => TOKEN_RE.test(t)))].slice(0, MAX_SAVED);
}

async function writeCookies(active: string | null, saved: string[]) {
  const jar = await cookies();
  if (active) jar.set(COOKIE, active, cookieOptions());
  else await clearCookie(COOKIE);
  const list = [...new Set(saved)].filter((t) => t !== active).slice(0, MAX_SAVED);
  if (list.length) jar.set(SAVED_COOKIE, list.join('.'), cookieOptions());
  else await clearCookie(SAVED_COOKIE);
}

/** user_id живых сессий по токенам. */
async function aliveOwners(tokens: string[]): Promise<Map<string, number>> {
  if (tokens.length === 0) return new Map();
  const hashes = tokens.map(sha256);
  const rows = await db()<{ token_hash: string; user_id: number }[]>`
    select token_hash, user_id from sessions where token_hash = any(${hashes}) and expires_at > now()`;
  const byHash = new Map(rows.map((r) => [r.token_hash, r.user_id]));
  const out = new Map<string, number>();
  for (const t of tokens) {
    const uid = byHash.get(sha256(t));
    if (uid !== undefined) out.set(t, uid);
  }
  return out;
}

async function newSessionToken(userId: number, info?: ReqInfo): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  const i = info ?? (await reqInfo());
  await db()`
    insert into sessions (token_hash, user_id, expires_at, device, place, ip_hash, device_key)
    values (${sha256(token)}, ${userId}, ${expires}, ${i.device}, ${i.place}, ${i.ipHash}, ${i.deviceKey})`;
  return token;
}

/** Хеш токена текущей сессии — чтобы отметить «это устройство» в списке и не завершить его по ошибке. */
export async function currentSessionHash(): Promise<string | null> {
  const t = await readToken();
  return t ? sha256(t) : null;
}

/**
 * Вход в аккаунт. Если на устройстве уже кто-то вошёл, его аккаунт не выходит,
 * а переезжает в «сохранённые» — между ними можно переключаться без пароля.
 */
export async function createSession(userId: number, info?: ReqInfo): Promise<void> {
  const token = await newSessionToken(userId, info);
  const current = await readToken();
  // Текущий — первым; повторы убираем, чтобы не удалить живую сессию как «дубликат».
  const device = [...new Set(current ? [current, ...(await readSaved())] : await readSaved())];
  const owners = await aliveOwners(device);
  const keep: string[] = [];
  const drop: string[] = [];
  for (const t of device) {
    const uid = owners.get(t);
    // Старую сессию того же аккаунта заменяем новой, мёртвые выкидываем.
    if (uid === undefined) continue;
    if (uid === userId) drop.push(t);
    else if (!keep.some((k) => owners.get(k) === uid)) keep.push(t);
    else drop.push(t);
  }
  if (drop.length) await db()`delete from sessions where token_hash = any(${drop.map(sha256)})`;
  // Самые старые сохранённые вылетают, если их больше лимита.
  const overflow = keep.slice(MAX_SAVED);
  if (overflow.length) await db()`delete from sessions where token_hash = any(${overflow.map(sha256)})`;
  await writeCookies(token, keep.slice(0, MAX_SAVED));
}

/** Пересоздать сессию текущего аккаунта (после смены пароля), не трогая сохранённые. */
export async function renewSession(userId: number): Promise<void> {
  const token = await newSessionToken(userId);
  await writeCookies(token, await readSaved());
}

/** Выйти из текущего аккаунта. Если есть сохранённые — переключаемся на первый живой. */
export async function destroySession(): Promise<void> {
  const current = await readToken();
  if (current) await db()`delete from sessions where token_hash = ${sha256(current)}`;
  const saved = (await readSaved()).filter((t) => t !== current);
  const owners = await aliveOwners(saved);
  const alive = saved.filter((t) => owners.has(t));
  await writeCookies(alive[0] ?? null, alive.slice(1));
}

/** Выйти из всех аккаунтов на этом устройстве. */
export async function destroyAllOnDevice(): Promise<void> {
  const current = await readToken();
  const all = [...new Set([...(current ? [current] : []), ...(await readSaved())])];
  if (all.length) await db()`delete from sessions where token_hash = any(${all.map(sha256)})`;
  await writeCookies(null, []);
}

/** Переключиться на сохранённый аккаунт. Текущий при этом тоже остаётся сохранённым. */
export async function switchToSaved(userId: number): Promise<boolean> {
  const current = await readToken();
  const saved = (await readSaved()).filter((t) => t !== current);
  const owners = await aliveOwners(saved);
  const target = saved.find((t) => owners.get(t) === userId);
  if (!target) return false;
  const rest = saved.filter((t) => t !== target && owners.has(t));
  const currentAlive = current ? (await aliveOwners([current])).has(current) : false;
  await writeCookies(target, currentAlive ? [current!, ...rest] : rest);
  await db()`update sessions set expires_at = now() + make_interval(days => ${SESSION_DAYS})
             where token_hash = ${sha256(target)}`;
  return true;
}

/** Убрать сохранённый аккаунт с устройства (его сессия удаляется). */
export async function forgetSaved(userId: number): Promise<void> {
  const current = await readToken();
  const saved = (await readSaved()).filter((t) => t !== current);
  const owners = await aliveOwners(saved);
  const gone = saved.filter((t) => owners.get(t) === userId || !owners.has(t));
  if (gone.length) await db()`delete from sessions where token_hash = any(${gone.map(sha256)})`;
  await writeCookies(current, saved.filter((t) => !gone.includes(t)));
}

/** Сохранённые на этом устройстве аккаунты (кроме текущего). */
export const getSavedAccounts = cache(async (): Promise<SavedAccount[]> => {
  const saved = await readSaved();
  if (saved.length === 0) return [];
  const hashes = saved.map(sha256);
  const rows = await db()<{ token_hash: string; id: number; nick: string; role: string; xp: number | null }[]>`
    select s.token_hash, u.id, u.nick, u.role, st.xp
    from sessions s
    join users u on u.id = s.user_id
    left join user_stats st on st.user_id = u.id
    where s.token_hash = any(${hashes}) and s.expires_at > now() and u.banned_at is null`;
  const me = await getCurrentUser();
  const order = new Map(hashes.map((h, i) => [h, i]));
  return rows
    .filter((r) => isRole(r.role) && r.id !== me?.id)
    .sort((a, b) => order.get(a.token_hash)! - order.get(b.token_hash)!)
    .map((r) => ({ id: r.id, nick: r.nick, role: r.role as Role, level: levelInfo(r.xp ?? 0).level }));
});

/** Текущий пользователь по cookie. Кешируется на время одного запроса. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = await readToken();
  if (!token) return null;
  const hash = sha256(token);
  const [row] = await db()<{
    id: number; nick: string; role: string; staff_level: number; can_publish_video: boolean;
    email: string | null; email_verified_at: Date | null; avatar_path: string | null; frame: string;
    renew: boolean; touch: boolean;
  }[]>`
    select u.id, u.nick, u.role, u.staff_level, u.can_publish_video, u.email, u.email_verified_at, u.avatar_path, u.frame,
           s.expires_at < now() + make_interval(days => ${EXTEND_WHEN_LEFT_DAYS}) as renew,
           s.last_seen_at < now() - interval '5 minutes' as touch
    from sessions s join users u on u.id = s.user_id
    where s.token_hash = ${hash} and s.expires_at > now() and u.banned_at is null`;
  if (!row || !isRole(row.role)) return null;
  // Пока аккаунтом пользуются, вход не слетает. «Был в сети» в списке устройств — с точностью до 5 минут.
  if (row.renew) {
    await db()`update sessions set expires_at = now() + make_interval(days => ${SESSION_DAYS}), last_seen_at = now()
               where token_hash = ${hash}`;
  } else if (row.touch) {
    await db()`update sessions set last_seen_at = now() where token_hash = ${hash}`;
  }
  return {
    id: row.id,
    nick: row.nick,
    role: row.role,
    staffLevel: isStaffLevel(row.staff_level) ? row.staff_level : 0,
    canPublishVideo: row.can_publish_video,
    email: row.email,
    emailVerified: row.email_verified_at !== null,
    avatar: row.avatar_path ? imageUrl(row.avatar_path) : null,
    frame: isFrame(row.frame) ? row.frame : 'silver',
  };
});

/** Для долгих потоков (чат): токен читаем один раз, потом периодически проверяем, жива ли сессия. */
export async function readSessionToken(): Promise<string | null> {
  return readToken();
}

export async function isSessionAlive(token: string): Promise<boolean> {
  const [row] = await db()`
    select 1 from sessions s join users u on u.id = s.user_id
    where s.token_hash = ${sha256(token)} and s.expires_at > now() and u.banned_at is null`;
  return !!row;
}
