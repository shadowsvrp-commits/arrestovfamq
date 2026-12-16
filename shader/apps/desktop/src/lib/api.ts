import { clientName, secretGet, secretSet } from './platform';

const DEFAULT_API = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:4000';
export const apiBase = () => localStorage.getItem('shader:api') || DEFAULT_API;
export function setApiBase(url: string | null) {
  if (url) localStorage.setItem('shader:api', url.replace(/\/+$/, ''));
  else localStorage.removeItem('shader:api');
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public retryAfter?: number,
  ) {
    super(message);
  }
}

let token: string | null = null;
let onLogout: (() => void) | null = null;
export const setLogoutHandler = (fn: () => void) => (onLogout = fn);

export async function loadSession() {
  token = await secretGet('session');
  return token;
}
export async function saveSession(t: string | null, deviceToken?: string) {
  token = t;
  await secretSet('session', t);
  if (deviceToken) await secretSet('device', deviceToken);
}
export const deviceToken = () => secretGet('device').then((d) => d ?? undefined);
export const hasSession = () => !!token;

type Opts = { body?: unknown; form?: FormData; signal?: AbortSignal };

export async function api<T>(method: string, path: string, opts: Opts = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-Shader-Client': clientName() };
  if (token) headers.Authorization = `Bearer ${token}`;
  let body: string | FormData | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  let res: Response;
  try {
    res = await fetch(apiBase() + path, { method, headers, body, signal: opts.signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, 'offline', 'Нет связи с сервером SHADER. Проверьте интернет.');
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string; retryAfter?: number };
  if (!res.ok) {
    if (res.status === 401 && token && path !== '/auth/logout') {
      await saveSession(null);
      onLogout?.();
    }
    throw new ApiError(res.status, data.error ?? 'error', data.message ?? 'Не получилось. Попробуйте ещё раз.', data.retryAfter);
  }
  return data as T;
}

export const get = <T>(p: string, signal?: AbortSignal) => api<T>('GET', p, { signal });
export const post = <T>(p: string, body?: unknown) => api<T>('POST', p, { body: body ?? {} });
export const patch = <T>(p: string, body: unknown) => api<T>('PATCH', p, { body });
export const del = <T>(p: string) => api<T>('DELETE', p);
