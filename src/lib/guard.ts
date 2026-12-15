import 'server-only';
import { redirect } from 'next/navigation';
import { getCurrentUser, type CurrentUser } from './auth';
import { mailReady } from './email';
import { can, type Perm } from './staff';

/** Аккаунту нужно привязать (или подтвердить) почту, прежде чем пользоваться сайтом. */
export async function needsEmail(me: CurrentUser): Promise<boolean> {
  if (!me.email) return true;
  return !me.emailVerified && (await mailReady());
}

/** Страницы только для участников: гостя отправляем на вход, аккаунт без почты — привязать её. */
export async function requireMember(path: string): Promise<CurrentUser> {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${encodeURIComponent(path)}`);
  if (await needsEmail(me)) redirect('/profile?need=email');
  return me;
}

/** Для серверных действий: текущий пользователь, если у него есть право. */
export async function staffWith(perm: Perm): Promise<CurrentUser | null> {
  const me = await getCurrentUser();
  return me && can(me.staffLevel, perm) ? me : null;
}

/** Для серверных действий и API участников: вошёл и привязал почту. Иначе null. */
export async function memberOrNull(): Promise<CurrentUser | null> {
  const me = await getCurrentUser();
  if (!me || (await needsEmail(me))) return null;
  return me;
}
