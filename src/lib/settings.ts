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
