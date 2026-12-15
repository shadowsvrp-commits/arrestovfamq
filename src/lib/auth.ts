import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { db } from './db';
import { isRole, type Role } from './roles';

const COOKIE = process.env.NODE_ENV === 'production' ? '__Host-arrestov' : 'arrestov_session';
const SESSION_DAYS = 30;

export type CurrentUser = {
  id: number;
  nick: string;
  role: Role;
  canPublishVideo: boolean;
};

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export async function createSession(userId: number): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await db()`insert into sessions (token_hash, user_id, expires_at) values (${sha256(token)}, ${userId}, ${expires})`;
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db()`delete from sessions where token_hash = ${sha256(token)}`;
  jar.delete(COOKIE);
}

/** Текущий пользователь по cookie. Кешируется на время одного запроса. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const [row] = await db()<{ id: number; nick: string; role: string; can_publish_video: boolean }[]>`
    select u.id, u.nick, u.role, u.can_publish_video
    from sessions s join users u on u.id = s.user_id
    where s.token_hash = ${sha256(token)} and s.expires_at > now()`;
  if (!row || !isRole(row.role)) return null;
  return { id: row.id, nick: row.nick, role: row.role, canPublishVideo: row.can_publish_video };
});

/** Для долгих потоков (чат): токен читаем один раз, потом периодически проверяем, жива ли сессия. */
export async function readSessionToken(): Promise<string | null> {
  return (await cookies()).get(COOKIE)?.value ?? null;
}

export async function isSessionAlive(token: string): Promise<boolean> {
  const [row] = await db()`select 1 from sessions where token_hash = ${sha256(token)} and expires_at > now()`;
  return !!row;
}
