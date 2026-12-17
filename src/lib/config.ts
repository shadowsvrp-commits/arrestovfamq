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

/**
 * SHADER на телефоне — веб-приложение на экране «Домой». Своего User-Agent у него нет, поэтому при запуске
 * (адрес /m из манифеста) ставится эта метка. Как и метка в User-Agent, это выбор вида, а не защита.
 * Если страницу с меткой открыть во вкладке браузера, а не с экрана «Домой», она сама уходит на главную сайта.
 */
export const PHONE_COOKIE = 'sh_phone';
export const isPhoneApp = (cookie: string | undefined) => cookie === '1';

/**
 * SHADER для Android — отдельное приложение (файл SHADER.apk из Releases), пишет в User-Agent ShaderAndroid/<версия>.
 * Это тоже выбор вида, а не защита.
 */
const ANDROID_UA = /ShaderAndroid\/\d+\.\d+\.\d+/;
export const isAndroidApp = (ua: string) => ANDROID_UA.test(ua);
export const ANDROID_APK_URL = 'https://github.com/shadowsvrp-commits/arrestov/releases/download/android/SHADER.apk';

/** Вид приложения: 'desktop' — SHADER для Windows, 'phone' — на телефоне (приложение для Android или значок на экране «Домой»), null — обычный браузер. */
export function appMode(ua: string, phoneCookie: string | undefined): 'desktop' | 'phone' | null {
  if (isAppUA(ua)) return 'desktop';
  if (isAndroidApp(ua)) return 'phone';
  return isPhoneApp(phoneCookie) ? 'phone' : null;
}

/** Телефон по User-Agent — чтобы на главной первой показать нужную кнопку. */
export function phoneOS(ua: string): 'ios' | 'android' | null {
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && /Mobile\//.test(ua))) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return null;
}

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
