'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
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
import { clear, hit, minutesText, retryAfter, sweep } from '@/lib/rate-limit';
import { ipKey } from '@/lib/request';

export type FormState = { error?: string; ok?: string } | undefined;

export type RegState = { error?: string; step?: 'code'; token?: string; email?: string } | undefined;

const NICK_RE = /^[A-Za-z0-9_]{3,24}$/;
const ALLOWED_NEXT = new Set(['/', '/staff', '/top', '/chat', '/video', '/laws', '/laws/ogp', '/blacklist', '/profile']);

function safeNext(v: FormDataEntryValue | null): string {
  const s = typeof v === 'string' ? v : '/';
  if (ALLOWED_NEXT.has(s)) return s;
  // Профиль участника: /u/<ник>
  return /^\/u\/[A-Za-z0-9_]{3,24}$/.test(s) ? s : '/';
}

export async function login(_prev: FormState, form: FormData): Promise<FormState> {
  const nick = String(form.get('nick') ?? '').trim();
  const password = String(form.get('password') ?? '');
  if (!nick || !password) return { error: 'Введите ник и пароль' };
  if (nick.length > 24 || password.length > 128) return { error: 'Неверный ник или пароль' };

  const ip = await ipKey();
  const nickBucket = `login:nick:${nick.toLowerCase()}`;
  const ipBucket = `login:ip:${ip}`;
  const wait = Math.max(await retryAfter(nickBucket, 5, 900), await retryAfter(ipBucket, 20, 900));
  if (wait) return { error: `Слишком много попыток. Попробуйте через ${minutesText(wait)}.` };

  const [user] = await db()<{ id: number; password_hash: string; banned_at: Date | null; ban_reason: string | null }[]>`
    select id, password_hash, banned_at, ban_reason from users where lower(nick) = lower(${nick})`;
  const ok = await verifyPassword(user?.password_hash ?? null, password);
  if (!ok || !user) {
    await hit(nickBucket, ipBucket);
    return { error: 'Неверный ник или пароль' };
  }
  // О блокировке говорим только тому, кто знает пароль.
  if (user.banned_at) {
    return { error: `Аккаунт заблокирован${user.ban_reason ? `: ${user.ban_reason}` : ''}. Обратитесь к руководству семьи.` };
  }

  await clear(nickBucket);
  if (Math.random() < 0.1) await sweep();
  await createSession(user.id);
  revalidatePath('/', 'layout');
  redirect(safeNext(form.get('next')));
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
    await createSession(id);
    revalidatePath('/', 'layout');
    redirect('/');
  }

  const nick = String(form.get('nick') ?? '').trim();
  const password = String(form.get('password') ?? '');
  const parsed = parseEmail(form.get('email'));
  if (!NICK_RE.test(nick)) return { error: 'Ник: 3–24 символа, латиница, цифры и _' };
  if ('error' in parsed) return { error: parsed.error };
  if (password.length < 8) return { error: 'Пароль — минимум 8 символов' };
  if (password.length > 128) return { error: 'Пароль слишком длинный' };
  if (password.toLowerCase().includes(nick.toLowerCase())) return { error: 'Пароль не должен содержать ник' };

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
  await createSession(id);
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
  if (next.length < 8) return { error: 'Новый пароль — минимум 8 символов' };
  if (next.length > 128) return { error: 'Пароль слишком длинный' };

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
  return { ok: 'Пароль изменён. Остальные устройства вышли из аккаунта.' };
}
