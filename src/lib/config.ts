export const DISCORD_URL = process.env.NEXT_PUBLIC_DISCORD_URL || 'https://discord.gg/arrestov';
export const FAMILY = 'Arrestov famq';
export const SLOGAN = ['Много шумишь?', 'Долго сидишь.'] as const;

/** Лаунчер добавляет эту метку в User-Agent. */
export const LAUNCHER_UA = 'ArrestovLauncher/';

/** С этой версии лаунчер обновляется сам; кто на более старой, должен один раз скачать установщик. */
const LAUNCHER_SELF_UPDATE = [1, 1, 0];

/** true — лаунчер старше 1.1.0 и сам не обновится. */
export function launcherNeedsReinstall(ua: string): boolean {
  const m = /ArrestovLauncher\/(\d+)\.(\d+)\.(\d+)/.exec(ua);
  if (!m) return false;
  const v = m.slice(1, 4).map(Number);
  for (let i = 0; i < 3; i++) if (v[i] !== LAUNCHER_SELF_UPDATE[i]) return v[i] < LAUNCHER_SELF_UPDATE[i];
  return false;
}
