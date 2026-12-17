import 'server-only';
import { cache } from 'react';
import { db } from './db';

/** Ссылка на установщик лаунчера: её задаёт админ, кнопка «Скачать лаунчер» видна всем. */
export const getLauncherUrl = cache(async (): Promise<string> => {
  const [row] = await db()<{ value: string }[]>`select value from settings where key = 'launcher_url'`;
  return row?.value ?? '';
});

/** Только https-ссылка без логина/пароля внутри. */
export function cleanDownloadUrl(raw: unknown): string | null {
  const s = String(raw ?? '').trim();
  if (s === '') return '';
  if (s.length > 500) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    return u.toString();
  } catch {
    return null;
  }
}

export type IceServer = { urls: string[]; username?: string; credential?: string };

/** Публичные STUN-серверы: по ним участники узнают свой внешний адрес для прямого звонка. */
const STUN: IceServer = { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478', 'stun:stun1.l.google.com:19302'] };

/** TURN — запасной путь для голоса, когда прямой звонок не проходит (мобильный интернет, NAT провайдера). */
export type TurnSettings = { urls: string[]; username: string; credential: string };

export const getTurn = cache(async (): Promise<TurnSettings | null> => {
  const rows = await db()<{ key: string; value: string }[]>`
    select key, value from settings where key in ('turn_urls', 'turn_user', 'turn_pass')`;
  const m = new Map(rows.map((r) => [r.key, r.value]));
  const urls = (m.get('turn_urls') ?? '').split(/\s+/).filter(Boolean);
  if (!urls.length) return null;
  return { urls, username: m.get('turn_user') ?? '', credential: m.get('turn_pass') ?? '' };
});

/** Серверы для WebRTC: STUN всегда, TURN — если админ его указал. Отдаются только участникам сервера. */
export async function getIceServers(): Promise<IceServer[]> {
  const turn = await getTurn();
  return turn ? [STUN, { urls: turn.urls, username: turn.username, credential: turn.credential }] : [STUN];
}

/** Адрес TURN: turn: или turns:, хост, порт и при желании ?transport=udp|tcp. */
export function cleanTurnUrls(raw: unknown): string[] | null {
  const list = String(raw ?? '').split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
  if (list.length > 6) return null;
  for (const u of list) if (!/^turns?:[a-z0-9.-]{3,100}(?::\d{2,5})?(?:\?transport=(?:udp|tcp))?$/i.test(u)) return null;
  return list;
}
