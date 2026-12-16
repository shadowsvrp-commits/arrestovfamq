export const DISCORD_URL = process.env.NEXT_PUBLIC_DISCORD_URL || 'https://discord.gg/arrestov';
export const FAMILY = 'Arrestov famq';
export const SLOGAN = ['Много шумишь?', 'Долго сидишь.'] as const;

/** Лаунчер добавляет эту метку в User-Agent. */
export const LAUNCHER_UA = 'ArrestovLauncher/';

/** С этой версии лаунчер обновляется сам; кто на более старой, должен один раз скачать установщик. */
const LAUNCHER_SELF_UPDATE = [1, 1, 0];

/** С этой версии в лаунчере две вкладки (Arrestov и SHADER) и работает микрофон. */
export const LAUNCHER_TABS = [1, 2, 0];

/** Версия лаунчера из User-Agent или null, если это не лаунчер. */
export function launcherVersion(ua: string): number[] | null {
  const m = /ArrestovLauncher\/(\d+)\.(\d+)\.(\d+)/.exec(ua);
  return m ? m.slice(1, 4).map(Number) : null;
}

/** true — это лаунчер версии ниже min. */
export function launcherOlderThan(ua: string, min: number[]): boolean {
  const v = launcherVersion(ua);
  if (!v) return false;
  for (let i = 0; i < 3; i++) if (v[i] !== min[i]) return v[i] < min[i];
  return false;
}

/** true — лаунчер старше 1.1.0 и сам не обновится. */
export function launcherNeedsReinstall(ua: string): boolean {
  return launcherOlderThan(ua, LAUNCHER_SELF_UPDATE);
}
