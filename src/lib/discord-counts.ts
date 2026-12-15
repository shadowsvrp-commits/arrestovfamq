import 'server-only';
import { DISCORD_URL } from './config';

export type DiscordCounts = { online: number; members: number };

/** Код приглашения из ссылки вида discord.gg/arrestov или discord.com/invite/arrestov. */
export function inviteCode(url = DISCORD_URL): string | null {
  return /discord(?:\.gg|(?:app)?\.com\/invite)\/([\w-]{2,40})\/?$/i.exec(url)?.[1] ?? null;
}

/**
 * Сколько людей в Discord семьи и сколько из них в сети — открытые данные приглашения.
 * Ответ кешируется на 10 минут. Discord недоступен — счётчиков просто нет.
 */
export async function getDiscordCounts(): Promise<DiscordCounts | null> {
  const code = inviteCode();
  if (!code) return null;
  try {
    const res = await fetch(`https://discord.com/api/v10/invites/${encodeURIComponent(code)}?with_counts=true`, {
      next: { revalidate: 600 },
      signal: AbortSignal.timeout(1500),
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { approximate_presence_count?: unknown; approximate_member_count?: unknown };
    const online = Number(j.approximate_presence_count);
    const members = Number(j.approximate_member_count);
    if (!Number.isFinite(online) || !Number.isFinite(members) || members <= 0) return null;
    return { online: Math.max(0, Math.round(online)), members: Math.round(members) };
  } catch {
    return null;
  }
}
