import 'server-only';
import { headers } from 'next/headers';
import { db } from './db';
import { decryptSecret } from './email';

/**
 * Привязка Discord через OAuth2 (scope identify: id, ник, имя и аватар — без почты и серверов).
 * Client ID и Client Secret вписывают в админке; секрет хранится зашифрованным.
 * DISCORD_TEST_BASE — адрес заглушки Discord для автотестов, на проде не задаётся.
 */
const TEST = process.env.DISCORD_TEST_BASE || '';
const AUTHORIZE = TEST ? `${TEST}/oauth2/authorize` : 'https://discord.com/oauth2/authorize';
const API = TEST ? `${TEST}/api` : 'https://discord.com/api/v10';
const CDN = TEST ? `${TEST}/cdn` : 'https://cdn.discordapp.com';

export const DISCORD_ID_RE = /^\d{5,25}$/;
const CLIENT_ID_RE = /^\d{15,25}$/;
const AVATAR_HASH_RE = /^(a_)?[0-9a-f]{32}$/;
const AVATAR_MAX = 4 * 1024 * 1024;

export type DiscordSettings = { clientId: string; hasSecret: boolean };

export async function getDiscordSettings(): Promise<DiscordSettings> {
  const rows = await db()<{ key: string; value: string }[]>`
    select key, value from settings where key in ('discord_client_id', 'discord_client_secret')`;
  const m = new Map(rows.map((r) => [r.key, r.value]));
  return { clientId: m.get('discord_client_id') ?? '', hasSecret: m.has('discord_client_secret') };
}

export async function discordReady(): Promise<boolean> {
  const s = await getDiscordSettings();
  return CLIENT_ID_RE.test(s.clientId) && s.hasSecret;
}

export const isClientId = (s: string) => CLIENT_ID_RE.test(s);

/** Адрес сайта для redirect_uri. Он должен буква в букву совпадать с адресом в Discord Developer Portal. */
export async function siteOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto.split(',')[0]!.trim()}://${host}`;
}

export const redirectUri = (origin: string) => `${origin}/api/discord/callback`;

export function authorizeUrl(clientId: string, redirect: string, state: string): string {
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: 'identify',
    redirect_uri: redirect,
    state,
    prompt: 'none',
  });
  return `${AUTHORIZE}?${q}`;
}

export type DiscordUser = { id: string; username: string; name: string | null; avatar: string | null };

async function timedFetch(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, { ...init, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10_000) });
}

/** Код из Discord → данные пользователя. Ошибка — короткий код для страницы профиля. */
export async function fetchDiscordUser(code: string, redirect: string): Promise<DiscordUser | { error: string }> {
  const s = await getDiscordSettings();
  const [row] = await db()<{ value: string }[]>`select value from settings where key = 'discord_client_secret'`;
  const secret = row ? decryptSecret(row.value) : null;
  if (!CLIENT_ID_RE.test(s.clientId) || !secret) return { error: 'off' };

  let token: string;
  try {
    const res = await timedFetch(`${API}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirect,
        client_id: s.clientId,
        client_secret: secret,
      }),
    });
    if (!res.ok) return { error: 'token' };
    const data = (await res.json()) as { access_token?: unknown };
    if (typeof data.access_token !== 'string' || !data.access_token) return { error: 'token' };
    token = data.access_token;
  } catch {
    return { error: 'network' };
  }

  try {
    const res = await timedFetch(`${API}/users/@me`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return { error: 'token' };
    const u = (await res.json()) as { id?: unknown; username?: unknown; global_name?: unknown; avatar?: unknown };
    if (typeof u.id !== 'string' || !DISCORD_ID_RE.test(u.id) || typeof u.username !== 'string') return { error: 'token' };
    return {
      id: u.id,
      username: u.username.slice(0, 40),
      name: typeof u.global_name === 'string' && u.global_name.trim() ? u.global_name.trim().slice(0, 64) : null,
      avatar: typeof u.avatar === 'string' && AVATAR_HASH_RE.test(u.avatar) ? u.avatar : null,
    };
  } catch {
    return { error: 'network' };
  }
}

/** Скачивает аватар Discord (статичный PNG 512×512). Адрес собирается только из проверенных id и хеша. */
export async function downloadDiscordAvatar(id: string, hash: string): Promise<Buffer | null> {
  if (!DISCORD_ID_RE.test(id) || !AVATAR_HASH_RE.test(hash)) return null;
  try {
    const res = await timedFetch(`${CDN}/avatars/${id}/${hash}.png?size=512`);
    if (!res.ok) return null;
    const len = Number(res.headers.get('content-length') ?? 0);
    if (len > AVATAR_MAX) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > 0 && buf.length <= AVATAR_MAX ? buf : null;
  } catch {
    return null;
  }
}

/** Имя из Discord → «Имя в игре»: только буквы, цифры, пробел, _ . ' -, до 32 символов. */
export function cleanDisplayName(raw: string): string {
  const s = raw
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N} _.'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 32)
    .trim();
  return /^[\p{L}\p{N}]/u.test(s) ? s : '';
}
