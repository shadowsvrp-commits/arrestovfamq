import 'server-only';
import { redirect } from 'next/navigation';
import { getCurrentUser, type CurrentUser } from './auth';

/** Страницы только для участников: гостя отправляем на вход. */
export async function requireMember(path: string): Promise<CurrentUser> {
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=${encodeURIComponent(path)}`);
  return me;
}
