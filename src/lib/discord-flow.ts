import 'server-only';
import { cookies } from 'next/headers';

/** Короткоживущая cookie для OAuth: state, id аккаунта и что подтянуть (аватар, имя). */
const PROD = process.env.NODE_ENV === 'production';
const NAME = PROD ? '__Host-arrestov-dc' : 'arrestov_dc';

export type Pending = { state: string; userId: number; avatar: boolean; name: boolean };

export async function savePending(p: Pending): Promise<void> {
  (await cookies()).set(NAME, `${p.state}.${p.userId}.${p.avatar ? 1 : 0}${p.name ? 1 : 0}`, {
    httpOnly: true,
    secure: PROD,
    sameSite: 'lax',
    path: '/',
    maxAge: 600,
  });
}

/** Читает и сразу стирает: один state — одна попытка. */
export async function takePending(): Promise<Pending | null> {
  const jar = await cookies();
  const raw = jar.get(NAME)?.value ?? '';
  jar.set(NAME, '', { httpOnly: true, secure: PROD, sameSite: 'lax', path: '/', maxAge: 0 });
  const m = /^([A-Za-z0-9_-]{22,64})\.(\d{1,12})\.([01])([01])$/.exec(raw);
  if (!m) return null;
  return { state: m[1]!, userId: Number(m[2]), avatar: m[3] === '1', name: m[4] === '1' };
}
