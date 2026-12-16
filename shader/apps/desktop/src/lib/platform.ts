// Где запущено приложение: окно Tauri или обычный браузер (разработка, тесты).
export const inTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

/** Секреты (токен сеанса, токен устройства): в Tauri — системное хранилище (Windows Credential Manager, Keychain), в браузере — localStorage. */
export async function secretGet(key: string): Promise<string | null> {
  if (inTauri) {
    const { invoke } = await import('@tauri-apps/api/core');
    return (await invoke<string | null>('secret_get', { key }).catch(() => null)) ?? null;
  }
  return localStorage.getItem(`shader:${key}`);
}
export async function secretSet(key: string, value: string | null) {
  if (inTauri) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke(value === null ? 'secret_delete' : 'secret_set', value === null ? { key } : { key, value }).catch(() => {});
    return;
  }
  if (value === null) localStorage.removeItem(`shader:${key}`);
  else localStorage.setItem(`shader:${key}`, value);
}

export function osName() {
  const ua = navigator.userAgent;
  if (/Windows NT 10/.test(ua)) return 'Windows';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Mac OS X/.test(ua)) return 'macOS';
  if (/Android/.test(ua)) return 'Android';
  if (/iPhone|iPad/.test(ua)) return 'iOS';
  if (/Linux/.test(ua)) return 'Linux';
  return 'Неизвестная система';
}

export const APP_VERSION = '0.1.0';
export const clientName = () => `SHADER ${inTauri ? 'Desktop' : 'Web'} ${APP_VERSION}; ${osName()}`;

export async function windowAction(a: 'minimize' | 'maximize' | 'close') {
  if (!inTauri) return;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  const w = getCurrentWindow();
  if (a === 'minimize') await w.minimize();
  else if (a === 'maximize') await w.toggleMaximize();
  else await w.close();
}

/** Сайт проекта: документы, инструкции, поддержка. */
export const SITE_URL = (import.meta.env.VITE_SITE_URL as string | undefined)?.replace(/\/$/, '') || 'https://shadowsvrp-commits.github.io/shader';

/** В окне Tauri ссылки «в новой вкладке» открываем в системном браузере — и только https. */
export function installLinkHandler() {
  if (!inTauri) return;
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a || a.target !== '_blank') return;
    e.preventDefault();
    if (!/^https:\/\//i.test(a.href)) return;
    void import('@tauri-apps/plugin-opener').then(({ openUrl }) => openUrl(a.href)).catch(() => {});
  });
}
