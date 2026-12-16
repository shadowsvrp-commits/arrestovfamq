'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { encode } from 'uqr';
import { currentSessionHash, getCurrentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { decryptSecret, encryptSecret, hasAppSecret } from '@/lib/email';
import { verifyPassword } from '@/lib/password';
import { clear, hit, minutesText, retryAfter } from '@/lib/rate-limit';
import { checkSecondFactor, logEvent, MFA_LIMIT, MFA_WINDOW, reqInfo, securityMail } from '@/lib/security';
import { checkTotp, hashRecovery, newRecoveryCodes, newTotpSecret, otpauthUrl } from '@/lib/totp';

export type MfaSetup = { error?: string; secret?: string; qr?: boolean[][]; uri?: string } | undefined;
export type MfaState = { error?: string; ok?: string; codes?: string[] } | undefined;

async function saveRecoveryCodes(userId: number): Promise<string[]> {
  const codes = newRecoveryCodes();
  await db().begin(async (tx) => {
    await tx`delete from recovery_codes where user_id = ${userId}`;
    await tx`insert into recovery_codes ${tx(codes.map((c) => ({ user_id: userId, code_hash: hashRecovery(c) })))}`;
  });
  return codes;
}

/** Шаг 1: новый секрет и QR-код. Пока код не подтверждён, двухэтапная проверка не включена. */
export async function startMfa(): Promise<MfaSetup> {
  const me = await getCurrentUser();
  if (!me) return { error: 'Войдите заново' };
  if (!hasAppSecret()) return { error: 'На сервере не задан ключ шифрования (APP_SECRET). Сообщите администратору.' };
  const [u] = await db()<{ on: boolean }[]>`select totp_enabled_at is not null as on from users where id = ${me.id}`;
  if (u?.on) return { error: 'Двухэтапная проверка уже включена' };
  const secret = newTotpSecret();
  await db()`update users set totp_secret = ${encryptSecret(secret)} where id = ${me.id} and totp_enabled_at is null`;
  const uri = otpauthUrl(secret, me.nick);
  return { secret: secret.replace(/(.{4})/g, '$1 ').trim(), uri, qr: encode(uri, { border: 2 }).data };
}

/** Шаг 2: код из приложения — включаем и выдаём резервные коды (показываются один раз). */
export async function confirmMfa(_prev: MfaState, form: FormData): Promise<MfaState> {
  const me = await getCurrentUser();
  if (!me) return { error: 'Войдите заново' };
  const code = String(form.get('code') ?? '').replace(/\s/g, '');
  const bucket = `mfa:user:${me.id}`;
  const wait = await retryAfter(bucket, MFA_LIMIT, MFA_WINDOW);
  if (wait) return { error: `Слишком много неверных кодов. Попробуйте через ${minutesText(wait)}.` };

  const [u] = await db()<{ totp_secret: string | null; on: boolean }[]>`
    select totp_secret, totp_enabled_at is not null as on from users where id = ${me.id}`;
  if (u?.on) return { error: 'Двухэтапная проверка уже включена' };
  const secret = u?.totp_secret ? decryptSecret(u.totp_secret) : null;
  if (!secret) return { error: 'Начните настройку заново' };
  const step = checkTotp(secret, code);
  if (step === null) {
    await hit(bucket);
    return { error: 'Код не подошёл. Проверьте, что время на телефоне выставлено автоматически.' };
  }
  const done = await db()`
    update users set totp_enabled_at = now(), totp_last_step = ${step}
    where id = ${me.id} and totp_enabled_at is null returning 1`;
  if (!done.length) return { error: 'Двухэтапная проверка уже включена' };
  await clear(bucket);
  const codes = await saveRecoveryCodes(me.id);
  const info = await reqInfo(false);
  await logEvent(me.id, 'mfa_on', info);
  after(() => securityMail(me.id, 'включена двухэтапная проверка', ['Теперь при входе нужен код из приложения.'], info));
  revalidatePath('/profile');
  return { ok: 'Двухэтапная проверка включена', codes };
}

/** Выключить: нужен пароль и код (или резервный код). */
export async function disableMfa(_prev: MfaState, form: FormData): Promise<MfaState> {
  const me = await getCurrentUser();
  if (!me) return { error: 'Войдите заново' };
  const bucket = `mfa:user:${me.id}`;
  const wait = await retryAfter(bucket, MFA_LIMIT, MFA_WINDOW);
  if (wait) return { error: `Слишком много попыток. Попробуйте через ${minutesText(wait)}.` };
  const [u] = await db()<{ password_hash: string }[]>`select password_hash from users where id = ${me.id}`;
  const info = await reqInfo(false);
  const passOk = await verifyPassword(u?.password_hash ?? null, String(form.get('password') ?? '').slice(0, 128));
  if (!passOk || !(await checkSecondFactor(me.id, String(form.get('code') ?? '').slice(0, 20), info))) {
    await hit(bucket);
    return { error: 'Пароль или код неверный' };
  }
  await clear(bucket);
  await db()`update users set totp_secret = null, totp_enabled_at = null, totp_last_step = 0 where id = ${me.id}`;
  await db()`delete from recovery_codes where user_id = ${me.id}`;
  await logEvent(me.id, 'mfa_off', info);
  after(() => securityMail(me.id, 'двухэтапная проверка выключена', ['Для входа снова достаточно пароля.'], info));
  revalidatePath('/profile');
  return { ok: 'Двухэтапная проверка выключена' };
}

/** Новые резервные коды взамен старых: нужен код из приложения. */
export async function regenRecovery(_prev: MfaState, form: FormData): Promise<MfaState> {
  const me = await getCurrentUser();
  if (!me) return { error: 'Войдите заново' };
  const bucket = `mfa:user:${me.id}`;
  const wait = await retryAfter(bucket, MFA_LIMIT, MFA_WINDOW);
  if (wait) return { error: `Слишком много попыток. Попробуйте через ${minutesText(wait)}.` };
  const code = String(form.get('code') ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code) || !(await checkSecondFactor(me.id, code))) {
    await hit(bucket);
    return { error: 'Нужен действующий код из приложения' };
  }
  await clear(bucket);
  revalidatePath('/profile');
  return { ok: 'Старые резервные коды больше не действуют', codes: await saveRecoveryCodes(me.id) };
}

/** Завершить один сеанс (не текущий — для него есть «Выйти»). */
export async function revokeSession(form: FormData): Promise<void> {
  const me = await getCurrentUser();
  const id = Number(form.get('id'));
  if (!me || !Number.isSafeInteger(id) || id <= 0) return;
  const here = await currentSessionHash();
  const gone = await db()`
    delete from sessions where id = ${id} and user_id = ${me.id} and token_hash <> ${here ?? ''} returning 1`;
  if (gone.length) await logEvent(me.id, 'session_revoked');
  revalidatePath('/profile');
}

/** Завершить все сеансы, кроме этого устройства. */
export async function revokeOtherSessions(): Promise<void> {
  const me = await getCurrentUser();
  if (!me) return;
  const here = await currentSessionHash();
  const gone = await db()`delete from sessions where user_id = ${me.id} and token_hash <> ${here ?? ''} returning 1`;
  if (gone.length) await logEvent(me.id, 'sessions_revoked');
  revalidatePath('/profile');
}
