import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { db } from './db';
import { siteOrigin } from './discord';
import { decryptSecret, mailReady, sendMail } from './email';
import { ipKey } from './request';
import { checkTotp, hashRecovery, isRecoveryShape } from './totp';

const PROD = process.env.NODE_ENV === 'production';
/** Метка устройства: случайная, живёт долго, по ней узнаём «новое устройство». Сама по себе ничего не открывает. */
const DEVICE_COOKIE = PROD ? '__Host-arrestov-dev' : 'arrestov_dev';
const DEVICE_RE = /^[A-Za-z0-9_-]{32}$/;

const sha = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 32);

/** Хеш метки устройства. create — поставить метку, если её нет (только в Server Action / Route Handler). */
export async function deviceKey(create: boolean): Promise<string> {
  const jar = await cookies();
  let v = jar.get(DEVICE_COOKIE)?.value ?? '';
  if (!DEVICE_RE.test(v)) {
    if (!create) return '';
    v = randomBytes(24).toString('base64url');
    jar.set(DEVICE_COOKIE, v, {
      httpOnly: true,
      secure: PROD,
      sameSite: 'lax',
      path: '/',
      expires: new Date(Date.now() + 400 * 86400_000),
    });
  }
  return sha(v);
}

/** «Chrome · Windows», «Safari · iPhone», «Лаунчер · Windows». */
export function deviceLabel(ua: string): string {
  const os = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Windows/.test(ua)
          ? 'Windows'
          : /Mac OS X|Macintosh/.test(ua)
            ? 'macOS'
            : /CrOS/.test(ua)
              ? 'ChromeOS'
              : /Linux/.test(ua)
                ? 'Linux'
                : '';
  const app = /ArrestovLauncher\//.test(ua)
    ? 'Приложение SHADER'
    : /YaBrowser\//.test(ua)
      ? 'Яндекс Браузер'
      : /OPR\/|Opera/.test(ua)
        ? 'Opera'
        : /Edg\//.test(ua)
          ? 'Edge'
          : /Firefox\/|FxiOS\//.test(ua)
            ? 'Firefox'
            : /Chrome\/|CriOS\//.test(ua)
              ? 'Chrome'
              : /Safari\//.test(ua)
                ? 'Safari'
                : 'Браузер';
  return os ? `${app} · ${os}` : app;
}

/** Город и страна по заголовкам хостинга (Vercel). Точный адрес не храним. */
function placeFrom(h: Headers): string {
  const dec = (v: string | null) => {
    if (!v) return '';
    try {
      return decodeURIComponent(v).replace(/[^\p{L}\p{N} .'-]/gu, '').slice(0, 60);
    } catch {
      return '';
    }
  };
  const city = dec(h.get('x-vercel-ip-city'));
  const country = dec(h.get('x-vercel-ip-country')).toUpperCase().slice(0, 2);
  return [city, country].filter(Boolean).join(', ');
}

export type ReqInfo = { device: string; place: string; ipHash: string; deviceKey: string };

export async function reqInfo(createDevice = true): Promise<ReqInfo> {
  const h = await headers();
  return {
    device: deviceLabel(h.get('user-agent') ?? ''),
    place: placeFrom(h),
    ipHash: await ipKey(),
    deviceKey: await deviceKey(createDevice),
  };
}

export type EventKind =
  | 'login'
  | 'login_failed'
  | 'mfa_failed'
  | 'new_device'
  | 'recovery_used'
  | 'password_changed'
  | 'mfa_on'
  | 'mfa_off'
  | 'session_revoked'
  | 'sessions_revoked'
  | 'game_linked'
  | 'game_revoked';

export async function logEvent(userId: number, kind: EventKind, info?: ReqInfo): Promise<void> {
  const i = info ?? (await reqInfo(false));
  await db()`
    insert into login_events (user_id, kind, device, place, ip_hash, device_key)
    values (${userId}, ${kind}, ${i.device}, ${i.place}, ${i.ipHash}, ${i.deviceKey})`;
  // История хранится полгода.
  if (Math.random() < 0.05) await db()`delete from login_events where created_at < now() - interval '180 days'`;
}

/** Вход с устройства, на котором этот аккаунт раньше не входил (первый вход после регистрации не считается). */
export async function isNewDevice(userId: number, key: string): Promise<boolean> {
  if (!key) return false;
  const [row] = await db()<{ any_login: boolean; this_device: boolean }[]>`
    select exists (select 1 from login_events where user_id = ${userId} and kind = 'login') as any_login,
           exists (select 1 from login_events where user_id = ${userId} and kind = 'login' and device_key = ${key})
             or exists (select 1 from sessions where user_id = ${userId} and device_key = ${key}) as this_device`;
  return !!row && row.any_login && !row.this_device;
}

const when = (d = new Date()) =>
  d.toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + ' (МСК)';

/**
 * Письмо о важном событии в аккаунте. Только на подтверждённую почту и только если отправка настроена.
 * Ошибки отправки не ломают вход: письмо — подсказка, а не условие.
 */
export async function securityMail(userId: number, subject: string, lines: string[], info?: ReqInfo): Promise<void> {
  try {
    const [u] = await db()<{ nick: string; email: string | null; verified: boolean }[]>`
      select nick, email, email_verified_at is not null as verified from users where id = ${userId}`;
    if (!u?.email || !u.verified || !(await mailReady())) return;
    const origin = await siteOrigin().catch(() => '');
    const text = [
      `${u.nick}, здравствуйте.`,
      '',
      ...lines,
      '',
      info ? `Устройство: ${info.device}${info.place ? `, ${info.place}` : ''}` : '',
      `Время: ${when()}`,
      '',
      'Если это были не вы — смените пароль и завершите чужие сеансы в профиле:',
      `${origin}/profile#security`,
      '',
      '— SHADER',
    ]
      .filter((l, i, a) => l !== '' || a[i - 1] !== '')
      .join('\n');
    await sendMail(u.email, `SHADER: ${subject}`, text);
  } catch {
    // не мешаем основному действию
  }
}

// ───────── Второй шаг входа ─────────

export const MFA_LIMIT = 5;
export const MFA_WINDOW = 900;

/** Код из приложения или резервный код. true — принят (резервный код при этом гасится). */
export async function checkSecondFactor(userId: number, raw: string, info?: ReqInfo): Promise<boolean> {
  const code = raw.replace(/\s/g, '');
  if (/^\d{6}$/.test(code)) {
    const [u] = await db()<{ totp_secret: string | null; totp_last_step: string }[]>`
      select totp_secret, totp_last_step from users where id = ${userId} and totp_enabled_at is not null`;
    const secret = u?.totp_secret ? decryptSecret(u.totp_secret) : null;
    if (!secret) return false;
    const step = checkTotp(secret, code);
    if (step === null) return false;
    // Один код — один раз: повтор перехваченного кода не пройдёт.
    const moved = await db()`
      update users set totp_last_step = ${step} where id = ${userId} and totp_last_step < ${step} returning 1`;
    return moved.length > 0;
  }
  if (isRecoveryShape(code)) {
    const used = await db()`
      update recovery_codes set used_at = now()
      where user_id = ${userId} and code_hash = ${hashRecovery(code)} and used_at is null returning 1`;
    if (!used.length) return false;
    const [{ left } = { left: 0 }] = await db()<{ left: number }[]>`
      select count(*)::int as left from recovery_codes where user_id = ${userId} and used_at is null`;
    await logEvent(userId, 'recovery_used', info);
    await securityMail(userId, 'использован резервный код', [`Для входа применили резервный код. Осталось кодов: ${left}.`], info);
    return true;
  }
  return false;
}

// ───────── Обзор для профиля ─────────

export type SessionRow = { id: number; device: string; place: string; lastSeen: string; created: string; current: boolean };
export type EventRow = { id: number; kind: EventKind; device: string; place: string; at: string };
export type SecurityOverview = {
  mfaOn: boolean;
  mfaSince: string | null;
  recoveryLeft: number;
  sessions: SessionRow[];
  events: EventRow[];
};

export async function getSecurityOverview(userId: number, currentHash: string | null): Promise<SecurityOverview> {
  const [[u], sessions, events] = await Promise.all([
    db()<{ totp_enabled_at: Date | null; left: number }[]>`
      select u.totp_enabled_at,
             (select count(*)::int from recovery_codes r where r.user_id = u.id and r.used_at is null) as left
      from users u where u.id = ${userId}`,
    db()<{ id: string; token_hash: string; device: string; place: string; last_seen_at: Date; created_at: Date }[]>`
      select id, token_hash, device, place, last_seen_at, created_at from sessions
      where user_id = ${userId} and expires_at > now() order by last_seen_at desc limit 20`,
    db()<{ id: string; kind: EventKind; device: string; place: string; created_at: Date }[]>`
      select id, kind, device, place, created_at from login_events
      where user_id = ${userId} order by created_at desc limit 25`,
  ]);
  return {
    mfaOn: !!u?.totp_enabled_at,
    mfaSince: u?.totp_enabled_at?.toISOString() ?? null,
    recoveryLeft: u?.left ?? 0,
    sessions: sessions
      .map((s) => ({
        id: Number(s.id),
        device: s.device || 'Неизвестное устройство',
        place: s.place,
        lastSeen: s.last_seen_at.toISOString(),
        created: s.created_at.toISOString(),
        current: s.token_hash === currentHash,
      }))
      .sort((a, b) => Number(b.current) - Number(a.current)),
    events: events.map((e) => ({
      id: Number(e.id),
      kind: e.kind,
      device: e.device,
      place: e.place,
      at: e.created_at.toISOString(),
    })),
  };
}
