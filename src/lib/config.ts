/**
 * Приложение SHADER для Windows добавляет в User-Agent метку ShaderApp/<версия>
 * (до версии 1.3 оно называлось иначе и писало ArrestovLauncher/<версия> — такие ещё обновляются).
 */
const APP_UA = /(?:ShaderApp|ArrestovLauncher)\/(\d+)\.(\d+)\.(\d+)/;

/** С этой версии приложение обновляется само; кто на более старой, должен один раз скачать установщик. */
const APP_SELF_UPDATE = [1, 1, 0];

/** С этой версии серверы живут в отдельном виде окна (голос не обрывается) и работает микрофон. */
export const APP_VIEWS = [1, 2, 0];

/** Версия приложения из User-Agent или null, если это браузер. */
export function appVersion(ua: string): number[] | null {
  const m = APP_UA.exec(ua);
  return m ? m.slice(1, 4).map(Number) : null;
}

/** true — запрос из приложения SHADER. Это не защита (заголовок можно подделать), а выбор вида: сайт или приложение. */
export const isAppUA = (ua: string) => APP_UA.test(ua);

/** true — это приложение версии ниже min. */
export function appOlderThan(ua: string, min: number[]): boolean {
  const v = appVersion(ua);
  if (!v) return false;
  for (let i = 0; i < 3; i++) if (v[i] !== min[i]) return v[i]! < min[i]!;
  return false;
}

/** true — приложение старше 1.1.0 и само не обновится. */
export const appNeedsReinstall = (ua: string) => appOlderThan(ua, APP_SELF_UPDATE);

/** true — приложение умеет держать серверы в отдельном виде (1.2+). */
export const appHasViews = (ua: string) => !!appVersion(ua) && !appOlderThan(ua, APP_VIEWS);
