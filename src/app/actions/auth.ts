'use server';

import { createHash, randomBytes } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import {
  createSession,
  destroyAllOnDevice,
  destroySession,
  forgetSaved,
  getCurrentUser,
  renewSession,
  switchToSaved,
} from '@/lib/auth';
import { db } from '@/lib/db';
import { checkCode, emailProblem, issueCode, mailReady, parseEmail, type ParsedEmail } from '@/lib/email';
import { hashPassword, verifyPassword } from '@/lib/password';
import { passwordProblem } from '@/lib/password-rules';
import { clear, hit, minutesText, retryAfter, sweep } from '@/lib/rate-limit';
import { ipKey } from '@/lib/request';
import { ensureMember } from '@/lib/shader/server';
import {
  checkSecondFactor,
  isNewDevice,
  logEvent,
  MFA_LIMIT,
  MFA_WINDOW,
  reqInfo,
  securityMail,
  type ReqInfo,
} from '@/lib/security';

export type FormState = { error?: string; ok?: string } | undefined;

/** Вход: после пароля может понадобиться код второго шага. */
export type LoginState = { error?: string; step?: 'mfa'; token?: string } | undefined;

export type RegState = { error?: string; step?: 'code'; token?: string; email?: string } | undefined;

const NICK_RE = /^[A-Za-z0-9_]{3,24}$/;
const ALLOWED_NEXT = new Set(['/', '/staff', '/top', '/chat', '/video', '/laws', '/laws/ogp', '/blacklist', '/profile']);

function safeNext(v: FormDataEntryValue | null): string {
  const s = typeof v === 'string' ? v : '/';
  if (ALLOWED_NEXT.has(s)) return s;
  // Профиль участника: /u/<ник>
  if (/^\/u\/[A-Za-z0-9_]{3,24}$/.test(s)) return s;
  // SHADER: главная, программы, серверы и каналы
  return /^\/shader(\/apps|\/s(\/[a-z0-9-]{2,32}(\/(\d{1,12}|settings))?)?)?$/.test(s) ? s : '/';
}

const sha = (v: string) => createHash('sha256').update(v).digest('hex');
const CHALLENGE_RE = /^[A-Za-z0-9_-]{43}$/;

/** Вход состоялся: сессия, запись в историю, письмо о новом устройстве. */
async function finishLogin(userId: number, info: ReqInfo): Promise<void> {
  const fresh = await isNewDevice(userId, info.deviceKey);
  await createSession(userId, info);
  await logEvent(userId, 'login', info);
  // пропуск SHADER: сразу участник серверов с автовходом (только роль @everyone)
  await ensureMember(userId).catch(() => {});
  if (fresh) {
    await logEvent(userId, 'new_device', info);
    after(() =>
      securityMail(userId, 'вход с нового устройства', ['В ваш аккаунт вошли с устройства, которого раньше не было.'], info),
    );
  }
}

export async function login(_prev: LoginState, form: FormData): Promise<LoginState> {
  if (form.get('step') === 'mfa') return loginSecondStep(form);
  const nick = String(form.get('nick') ?? '').trim();
  const password = String(form.get('password') ?? '');
  if (!nick || !password) return { error: 'Введите ник и пароль' };
  if (nick.length > 24 || password.length > 128) return { error: 'Неверный ник или пароль' };

  const ip = await ipKey();
  const nickBucket = `login:nick:${nick.toLowerCase()}`;
  const ipBucket = `login:ip:${ip}`;
  const wait = Math.max(await retryAfter(nickBucket, 5, 900), await retryAfter(ipBucket, 20, 900));
  if (wait) return { error: `Слишком много попыток. Попробуйте через ${minutesText(wait)}.` };

  const [user] = await db()<{
    id: number; password_hash: string; banned_at: Date | null; ban_reason: string | null; mfa: boolean;
  }[]>`
    select id, password_hash, banned_at, ban_reason, totp_enabled_at is not null as mfa
    from users where lower(nick) = lower(${nick})`;
  const ok = await verifyPassword(user?.password_hash ?? null, password);
  if (!ok || !user) {
    await hit(nickBucket, ipBucket);
    if (user) await logEvent(user.id, 'login_failed');
    return { error: 'Неверный ник или пароль' };
  }
  // О блокировке говорим только тому, кто знает пароль.
  if (user.banned_at) {
    return { error: `Аккаунт заблокирован${user.ban_reason ? `: ${user.ban_reason}` : ''}. Обратитесь к руководству семьи.` };
  }

  await clear(nickBucket);
  if (Math.random() < 0.1) await sweep();
  const info = await reqInfo();
  const next = safeNext(form.get('next'));

  if (user.mfa) {
    // Пароль верный, но нужен код из приложения. Вход доводим только на этом же устройстве.
    const token = randomBytes(32).toString('base64url');
    await db()`delete from login_challenges where expires_at < now()`;
    await db()`
      insert into login_challenges (token_hash, user_id, next_path, device, device_key, expires_at)
      values (${sha(token)}, ${user.id}, ${next}, ${info.device}, ${info.deviceKey}, now() + interval '5 minutes')`;
    return { step: 'mfa', token };
  }

  await finishLogin(user.id, info);
  revalidatePath('/', 'layout');
  redirect(next);
}

async function loginSecondStep(form: FormData): Promise<LoginState> {
  const token = String(form.get('token') ?? '');
  const code = String(form.get('code') ?? '').trim().slice(0, 20);
  const expired = { error: 'Время на ввод кода вышло. Войдите заново.' };
  if (!CHALLENGE_RE.test(token)) return expired;
  const info = await reqInfo();
  const [ch] = await db()<{ user_id: number; next_path: string; device_key: string; tries: number }[]>`
    select user_id, next_path, device_key, tries from login_challenges
    where token_hash = ${sha(token)} and expires_at > now()`;
  if (!ch || ch.device_key !== info.deviceKey) return expired;
  const again = { step: 'mfa' as const, token };
  if (!code) return { ...again, error: 'Введите код' };

  const bucket = `mfa:user:${ch.user_id}`;
  const wait = await retryAfter(bucket, MFA_LIMIT, MFA_WINDOW);
  if (wait || ch.tries >= MFA_LIMIT) {
    await db()`delete from login_challenges where token_hash = ${sha(token)}`;
    return { error: `Слишком много неверных кодов. Попробуйте через ${minutesText(wait || MFA_WINDOW)}.` };
  }
  const [banned] = await db()`select 1 from users where id = ${ch.user_id} and banned_at is not null`;
  if (banned) return { error: 'Аккаунт заблокирован. Обратитесь к руководству семьи.' };

  if (!(await checkSecondFactor(ch.user_id, code, info))) {
    await hit(bucket);
    await db()`update login_challenges set tries = tries + 1 where token_hash = ${sha(token)}`;
    await logEvent(ch.user_id, 'mfa_failed', info);
    return { ...again, error: 'Неверный код. Проверьте время на телефоне или введите резервный код.' };
  }
  await db()`delete from login_challenges where token_hash = ${sha(token)}`;
  await clear(bucket);
  await finishLogin(ch.user_id, info);
  revalidatePath('/', 'layout');
  redirect(safeNext(ch.next_path));
}

async function createUser(nick: string, passwordHash: string, e: ParsedEmail, verified: boolean): Promise<number | string> {
  try {
    const [row] = await db()<{ id: number }[]>`
      insert into users (nick, password_hash, email, email_norm, email_verified_at)
      values (${nick}, ${passwordHash}, ${e.email}, ${e.norm}, ${verified ? new Date() : null})
      returning id`;
    return row!.id;
  } catch {
    return 'Ник или почта уже заняты';
  }
}

/**
 * Регистрация в два шага: ник, почта и пароль → код из письма → аккаунт.
 * Если отправка писем ещё не настроена, аккаунт создаётся сразу (почта уникальна, но не подтверждена).
 */
export async function register(_prev: RegState, form: FormData): Promise<RegState> {
  if (form.get('step') === 'code') {
    const token = String(form.get('token') ?? '');
    const email = String(form.get('email') ?? '');
    const res = await checkCode(token, form.get('code'));
    if ('error' in res) return { error: res.error, step: 'code', token, email };
    if (res.purpose !== 'register' || !res.nick || !res.password_hash) return { error: 'Запросите код заново' };
    const parsed = { email: res.email, norm: res.email_norm };
    const problem = await emailProblem(parsed, null);
    if (problem) return { error: problem };
    const id = await createUser(res.nick, res.password_hash, parsed, true);
    if (typeof id === 'string') return { error: id };
    await finishLogin(id, await reqInfo());
    revalidatePath('/', 'layout');
    redirect('/');
  }

  const nick = String(form.get('nick') ?? '').trim();
  const password = String(form.get('password') ?? '');
  const parsed = parseEmail(form.get('email'));
  if (!NICK_RE.test(nick)) return { error: 'Ник: 3–24 символа, латиница, цифры и _' };
  if ('error' in parsed) return { error: parsed.error };
  const weak = passwordProblem(password, nick);
  if (weak) return { error: weak };

  const ipBucket = `register:ip:${await ipKey()}`;
  const wait = await retryAfter(ipBucket, 5, 3600);
  if (wait) return { error: `Слишком много регистраций. Попробуйте через ${minutesText(wait)}.` };

  const [taken] = await db()`select 1 from users where lower(nick) = lower(${nick})`;
  if (taken) return { error: 'Этот ник уже занят' };
  const problem = await emailProblem(parsed, null);
  if (problem) return { error: problem };

  const hash = await hashPassword(password);
  if (await mailReady()) {
    const mailBucket = `code:email:${parsed.norm}`;
    const mailWait = await retryAfter(mailBucket, 3, 900);
    if (mailWait) return { error: `Письмо уже отправлено. Новое — через ${minutesText(mailWait)}.` };
    await hit(ipBucket, mailBucket);
    try {
      const token = await issueCode({ purpose: 'register', email: parsed, nick, passwordHash: hash });
      return { step: 'code', token, email: parsed.email };
    } catch {
      return { error: 'Не удалось отправить письмо. Проверьте адрес или попробуйте позже.' };
    }
  }

  const id = await createUser(nick, hash, parsed, false);
  if (typeof id === 'string') return { error: id };
  await hit(ipBucket);
  await finishLogin(id, await reqInfo());
  revalidatePath('/', 'layout');
  redirect('/');
}

/** Выйти из текущего аккаунта. Если на устройстве сохранены другие — включится следующий. */
export async function logout(): Promise<void> {
  await destroySession();
  revalidatePath('/', 'layout');
  redirect('/');
}

/** Выйти из всех аккаунтов на этом устройстве (например, если компьютер чужой). */
export async function logoutAll(): Promise<void> {
  await destroyAllOnDevice();
  revalidatePath('/', 'layout');
  redirect('/');
}

function userIdFrom(form: FormData): number | null {
  const id = Number(form.get('userId'));
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Переключиться на аккаунт, сохранённый на этом устройстве. Пароль не нужен: сессия уже есть. */
export async function switchAccount(form: FormData): Promise<void> {
  const id = userIdFrom(form);
  const ok = id !== null && (await switchToSaved(id));
  revalidatePath('/', 'layout');
  redirect(ok ? safeNext(form.get('next')) : '/login');
}

/** Убрать аккаунт из сохранённых на этом устройстве. */
export async function forgetAccount(form: FormData): Promise<void> {
  const id = userIdFrom(form);
  if (id !== null) await forgetSaved(id);
  revalidatePath('/', 'layout');
}

export async function changePassword(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await getCurrentUser();
  if (!me) return { error: 'Войдите заново' };
  const current = String(form.get('current') ?? '');
  const next = String(form.get('next') ?? '');
  const weak = passwordProblem(next, me.nick);
  if (weak) return { error: weak };
  if (next === current) return { error: 'Новый пароль совпадает с текущим' };

  const bucket = `password:user:${me.id}`;
  const wait = await retryAfter(bucket, 5, 900);
  if (wait) return { error: `Слишком много попыток. Попробуйте через ${minutesText(wait)}.` };

  const [row] = await db()<{ password_hash: string }[]>`select password_hash from users where id = ${me.id}`;
  if (!(await verifyPassword(row?.password_hash ?? null, current))) {
    await hit(bucket);
    return { error: 'Текущий пароль неверный' };
  }
  const hash = await hashPassword(next);
  await db()`update users set password_hash = ${hash} where id = ${me.id}`;
  // Выходим на всех устройствах и сразу создаём новую сессию здесь.
  await db()`delete from sessions where user_id = ${me.id}`;
  await renewSession(me.id);
  await clear(bucket);
  const info = await reqInfo();
  await logEvent(me.id, 'password_changed', info);
  after(() => securityMail(me.id, 'пароль изменён', ['Пароль от аккаунта изменён, остальные устройства вышли.'], info));
  return { ok: 'Пароль изменён. Остальные устройства вышли из аккаунта.' };
}
