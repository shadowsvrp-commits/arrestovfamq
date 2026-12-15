'use server';

import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { checkCode, emailProblem, issueCode, mailReady, parseEmail } from '@/lib/email';
import { hit, minutesText, retryAfter } from '@/lib/rate-limit';
import { isServer } from '@/lib/servers';
import { removeImage } from '@/lib/storage';
import { cleanLine } from '@/lib/text';
import { isFrame } from '@/lib/types';
import type { FormState } from './auth';

const GAME_NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} _.'-]{0,31}$/u;

/** Многострочный текст: без управляющих символов, не больше двух переводов строки подряд. */
function cleanText(v: unknown, max: number): string {
  return String(v ?? '')
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max + 1);
}

export async function saveProfile(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await getCurrentUser();
  if (!me) return { error: 'Войдите заново' };
  const gameName = cleanLine(form.get('game_name'), 32);
  const staticId = cleanLine(form.get('static_id'), 7);
  const server = String(form.get('main_server') ?? '');
  const discord = cleanLine(form.get('discord'), 40);
  const bio = cleanText(form.get('bio'), 300);
  const frame = String(form.get('frame') ?? 'silver');

  if (gameName && !GAME_NAME_RE.test(gameName)) return { error: 'Имя: буквы, цифры, пробел, _ или -, до 32 символов' };
  if (staticId && !/^\d{1,7}$/.test(staticId)) return { error: 'Статик — от 1 до 7 цифр' };
  if (server && !isServer(server)) return { error: 'Выберите сервер из списка' };
  if (discord.length > 40) return { error: 'Discord — до 40 символов' };
  if (bio.length > 300) return { error: 'О себе — до 300 символов' };
  if (!isFrame(frame)) return { error: 'Выберите рамку' };

  // Если Discord привязан, ник в нём берётся из привязки и вручную не меняется.
  await db()`
    update users set game_name = ${gameName || null}, static_id = ${staticId || null}, main_server = ${server || null},
      discord = case when discord_id is null then ${discord || null} else discord end, bio = ${bio || null}, frame = ${frame}
    where id = ${me.id}`;
  revalidatePath('/', 'layout');
  return { ok: 'Профиль сохранён' };
}

export async function removeAvatar(): Promise<{ ok: boolean }> {
  const me = await getCurrentUser();
  if (!me) return { ok: false };
  const [row] = await db()<{ avatar_path: string | null }[]>`
    update users u set avatar_path = null from (select avatar_path from users where id = ${me.id}) old
    where u.id = ${me.id} returning old.avatar_path`;
  if (row?.avatar_path) await removeImage(row.avatar_path).catch(() => {});
  revalidatePath('/', 'layout');
  return { ok: true };
}

// ───────── Почта ─────────

export type EmailState = { error?: string; ok?: string; step?: 'code'; token?: string; email?: string } | undefined;

/** Шаг 1: адрес → код на почту (или сразу привязка, если отправка писем не настроена). */
export async function requestEmailCode(_prev: EmailState, form: FormData): Promise<EmailState> {
  const me = await getCurrentUser();
  if (!me) return { error: 'Войдите заново' };
  const parsed = parseEmail(form.get('email'));
  if ('error' in parsed) return { error: parsed.error };
  const [cur] = await db()<{ email_norm: string | null; email_verified_at: Date | null }[]>`
    select email_norm, email_verified_at from users where id = ${me.id}`;
  const ready = await mailReady();
  if (cur?.email_norm === parsed.norm && (cur.email_verified_at || !ready)) return { error: 'Эта почта уже привязана' };
  const problem = await emailProblem(parsed, me.id);
  if (problem) return { error: problem };

  if (!ready) {
    try {
      await db()`update users set email = ${parsed.email}, email_norm = ${parsed.norm}, email_verified_at = null where id = ${me.id}`;
    } catch {
      return { error: 'К этой почте уже привязан другой аккаунт' };
    }
    revalidatePath('/', 'layout');
    return { ok: 'Почта привязана' };
  }

  const userBucket = `code:user:${me.id}`;
  const mailBucket = `code:email:${parsed.norm}`;
  const wait = Math.max(await retryAfter(userBucket, 5, 3600), await retryAfter(mailBucket, 3, 900));
  if (wait) return { error: `Слишком много писем. Попробуйте через ${minutesText(wait)}.` };
  await hit(userBucket, mailBucket);
  try {
    const token = await issueCode({ purpose: 'bind', email: parsed, userId: me.id });
    return { step: 'code', token, email: parsed.email };
  } catch {
    return { error: 'Не удалось отправить письмо. Проверьте адрес или попробуйте позже.' };
  }
}

/** Шаг 2: код из письма → почта привязана и подтверждена. */
export async function confirmEmailCode(_prev: EmailState, form: FormData): Promise<EmailState> {
  const me = await getCurrentUser();
  if (!me) return { error: 'Войдите заново' };
  const token = String(form.get('token') ?? '');
  const email = String(form.get('email') ?? '');
  const res = await checkCode(token, form.get('code'));
  if ('error' in res) return { error: res.error, step: 'code', token, email };
  if (res.purpose !== 'bind' || res.user_id !== me.id) return { error: 'Запросите код заново' };
  const problem = await emailProblem({ email: res.email, norm: res.email_norm }, me.id);
  if (problem) return { error: problem };
  try {
    await db()`
      update users set email = ${res.email}, email_norm = ${res.email_norm}, email_verified_at = now() where id = ${me.id}`;
  } catch {
    return { error: 'К этой почте уже привязан другой аккаунт' };
  }
  revalidatePath('/', 'layout');
  return { ok: 'Почта подтверждена' };
}

// ───────── Discord ─────────

export async function unlinkDiscord(): Promise<{ ok: boolean }> {
  const me = await getCurrentUser();
  if (!me) return { ok: false };
  await db()`
    update users set discord_id = null, discord_username = null, discord_name = null, discord_linked_at = null
    where id = ${me.id}`;
  revalidatePath('/', 'layout');
  return { ok: true };
}
