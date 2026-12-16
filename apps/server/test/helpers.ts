// Общие помощники тестов: поднимают API на свободном порту с тестовой базой и Redis (db 15).
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const outbox = mkdtempSync(join(tmpdir(), 'shader-outbox-'));
Object.assign(process.env, {
  NODE_ENV: 'test',
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://shader:shader-dev@127.0.0.1:5432/shader_test',
  REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://127.0.0.1:6379/15',
  OUTBOX_DIR: outbox,
  MEDIA_DIR: mkdtempSync(join(tmpdir(), 'shader-media-')),
  APP_SECRET: Buffer.alloc(32, 7).toString('base64'),
  TRUST_PROXY: 'loopback',
  PUBLIC_URL: 'http://127.0.0.1:0',
});

export type Res<T = any> = { status: number; body: T; headers: Headers };
export let base = '';

export async function boot() {
  const { migrate } = await import('../src/db/migrate.js');
  const { sql } = await import('../src/db/db.js');
  const { redis } = await import('../src/db/redis.js');
  await migrate(() => {});
  await sql`truncate users, auth_events restart identity cascade`;
  await redis.flushdb();
  const { createApp } = await import('../src/app.js');
  const app = await createApp();
  await app.listen(0, '127.0.0.1');
  const addr = app.getHttpServer().address() as { port: number };
  base = `http://127.0.0.1:${addr.port}`;
  return { app, sql, redis };
}

let ipSeq = 10;
/** Каждый «человек» в тестах ходит со своего IP — так лимиты на IP не мешают друг другу. */
export const newIp = () => `10.0.${Math.floor(ipSeq / 250)}.${(ipSeq++ % 250) + 1}`;

export async function api<T = any>(method: string, path: string, opts: { body?: unknown; token?: string; ip?: string; form?: FormData; client?: string } = {}): Promise<Res<T>> {
  const headers: Record<string, string> = { 'x-shader-client': opts.client ?? 'SHADER Test 0.1; Linux' };
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.ip) headers['x-forwarded-for'] = opts.ip;
  let body: FormData | string | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  const r = await fetch(base + path, { method, headers, body });
  const text = await r.text();
  let parsed: unknown = text;
  try {
    parsed = JSON.parse(text);
  } catch {}
  return { status: r.status, body: parsed as T, headers: r.headers };
}

/** Последнее письмо или SMS на адрес. */
export function lastLetter(to: string) {
  const files = readdirSync(outbox).sort();
  for (let i = files.length - 1; i >= 0; i--) {
    const l = JSON.parse(readFileSync(join(outbox, files[i]!), 'utf8')) as { to: string; subject: string; text: string };
    if (l.to === to) return l;
  }
  return null;
}
export function lastCode(to: string) {
  const m = /Код SHADER: (\d{6})/.exec(lastLetter(to)?.text ?? '');
  if (!m) throw new Error(`нет кода для ${to}`);
  return m[1]!;
}
export const letters = (to: string) =>
  readdirSync(outbox)
    .map((f) => JSON.parse(readFileSync(join(outbox, f), 'utf8')) as { to: string; subject: string; text: string })
    .filter((l) => l.to === to);

/** Зарегистрировать человека целиком и вернуть токены. */
export async function signup(username: string, email: string, password = 'Strong-pass-42', ip = newIp()) {
  const s = await api('POST', '/auth/register', { ip, body: { username, displayName: username, contact: email, password } });
  if (s.status !== 200) throw new Error(`register ${s.status} ${JSON.stringify(s.body)}`);
  const v = await api('POST', '/auth/register/verify', { ip, body: { ticket: s.body.ticket, code: lastCode(email) } });
  if (v.status !== 200) throw new Error(`verify ${v.status} ${JSON.stringify(v.body)}`);
  return { token: v.body.token as string, deviceToken: v.body.deviceToken as string, me: v.body.me, ip, password, email };
}
