import 'server-only';
import { cookies } from 'next/headers';
import { BASE_SERVER, isLawServer, LAWS_COOKIE, type LawServer } from './laws-meta';

/** Сервер для памятки: из адреса (?s=), иначе последний выбранный, иначе базовый. */
export async function pickLawServer(param: string | string[] | undefined): Promise<LawServer> {
  const fromUrl = Array.isArray(param) ? param[0] : param;
  if (isLawServer(fromUrl)) return fromUrl;
  const saved = (await cookies()).get(LAWS_COOKIE)?.value;
  const decoded = saved ? decodeURIComponent(saved) : undefined;
  return isLawServer(decoded) ? decoded : BASE_SERVER;
}
