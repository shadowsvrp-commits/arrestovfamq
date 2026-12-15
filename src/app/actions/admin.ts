'use server';

import { randomInt } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { isClientId } from '@/lib/discord';
import { encryptSecret, parseEmail, sendMail } from '@/lib/email';
import { fromMskInput } from '@/lib/format';
import { staffWith } from '@/lib/guard';
import { hashPassword } from '@/lib/password';
import { isRole, type Role } from '@/lib/roles';
import { cleanDownloadUrl } from '@/lib/settings';
import { maxAssignableStaff, mayGiveRole, outranks, type Perm } from '@/lib/staff';
import { cleanLine } from '@/lib/text';
import type { FormState } from './auth';

type Res = { ok: true } | { ok: false; error: string };

const DENIED = { ok: false, error: 'Нет доступа' } as const;
const toId = (v: unknown) => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

type Target = { id: number; nick: string; role: Role; staff_level: number; email_norm: string | null; banned_at: Date | null };

/**
 * Проверка для действий над чужим аккаунтом: есть право, и уровень цели ниже твоего.
 * selfOk — разрешить действие над собой (только для Management и только где сказано).
 */
async function guardTarget(perm: Perm, userId: unknown, selfOk = false) {
  const me = await staffWith(perm);
  if (!me) return { error: 'Нет доступа' } as const;
  const id = toId(userId);
  if (!id) return { error: 'Неверные данные' } as const;
  const [t] = await db()<Target[]>`select id, nick, role, staff_level, email_norm, banned_at from users where id = ${id}`;
  if (!t || !isRole(t.role)) return { error: 'Аккаунт не найден' } as const;
  const self = t.id === me.id;
  if (self && !selfOk) return { error: 'Со своим аккаунтом так нельзя' } as const;
  if (!self && !outranks(me.staffLevel, t.staff_level)) return { error: 'Нельзя менять аккаунт с таким же или более высоким уровнем' } as const;
  return { me, t } as const;
}

const refreshAccounts = () => {
  revalidatePath('/admin');
  revalidatePath('/', 'layout');
};

// ───────── Аккаунты ─────────

export async function setUserRole(userId: number, role: string): Promise<Res> {
  const g = await guardTarget('familyRoles', userId, true);
  if ('error' in g) return { ok: false, error: g.error ?? 'Ошибка' };
  const { me, t } = g;
  if (t.id === me.id && me.staffLevel < 7) return { ok: false, error: 'Свою роль может менять только Management' };
  if (!isRole(role)) return { ok: false, error: 'Неверная роль' };
  if (!mayGiveRole(me.staffLevel, role) || !mayGiveRole(me.staffLevel, t.role)) {
    return { ok: false, error: 'Такую роль ваш уровень выдать не может' };
  }
  await db()`update users set role = ${role} where id = ${t.id}`;
  refreshAccounts();
  revalidatePath('/staff');
  return { ok: true };
}

export async function setStaffLevel(userId: number, level: number): Promise<Res> {
  const g = await guardTarget('staffAssign', userId);
  if ('error' in g) return { ok: false, error: g.error ?? 'Ошибка' };
  if (!Number.isInteger(level) || level < 0 || level > maxAssignableStaff(g.me.staffLevel)) {
    return { ok: false, error: 'Такой уровень ваш уровень назначить не может' };
  }
  await db()`update users set staff_level = ${level} where id = ${g.t.id}`;
  refreshAccounts();
  return { ok: true };
}

export async function setVideoAccess(userId: number, on: boolean): Promise<Res> {
  const g = await guardTarget('videoAccess', userId, true);
  if ('error' in g) return { ok: false, error: g.error ?? 'Ошибка' };
  await db()`update users set can_publish_video = ${on === true} where id = ${g.t.id}`;
  revalidatePath('/admin');
  revalidatePath('/video');
  return { ok: true };
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

export async function resetPassword(userId: number): Promise<{ ok: true; password: string } | { ok: false; error: string }> {
  const g = await guardTarget('resetPassword', userId);
  if ('error' in g) return { ok: false, error: g.error ?? 'Ошибка' };
  const password = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  const hash = await hashPassword(password);
  await db()`update users set password_hash = ${hash} where id = ${g.t.id}`;
  await db()`delete from sessions where user_id = ${g.t.id}`;
  return { ok: true, password };
}

/** Блокировка: аккаунт выходит отовсюду, а его почту нельзя использовать для нового аккаунта. */
export async function banUser(userId: number, reasonRaw: string): Promise<Res> {
  const g = await guardTarget('ban', userId);
  if ('error' in g) return { ok: false, error: g.error ?? 'Ошибка' };
  const reason = cleanLine(reasonRaw, 200);
  if (reason.length < 3 || reason.length > 200) return { ok: false, error: 'Причина: от 3 до 200 символов' };
  const { me, t } = g;
  await db().begin(async (tx) => {
    await tx`update users set banned_at = now(), ban_reason = ${reason}, banned_by = ${me.id} where id = ${t.id}`;
    await tx`delete from sessions where user_id = ${t.id}`;
    if (t.email_norm) {
      await tx`
        insert into banned_emails (email_norm, reason, banned_by) values (${t.email_norm}, ${reason}, ${me.id})
        on conflict (email_norm) do update set reason = excluded.reason, banned_by = excluded.banned_by`;
    }
  });
  refreshAccounts();
  return { ok: true };
}

export async function unbanUser(userId: number): Promise<Res> {
  const g = await guardTarget('ban', userId);
  if ('error' in g) return { ok: false, error: g.error ?? 'Ошибка' };
  const { t } = g;
  await db().begin(async (tx) => {
    await tx`update users set banned_at = null, ban_reason = null, banned_by = null where id = ${t.id}`;
    if (t.email_norm) await tx`delete from banned_emails where email_norm = ${t.email_norm}`;
  });
  refreshAccounts();
  return { ok: true };
}

/** Заблокировать почту, к которой ещё не привязан аккаунт (например, известного нарушителя). */
export async function banEmail(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await staffWith('ban');
  if (!me) return { error: 'Нет доступа' };
  const e = parseEmail(form.get('email'));
  if ('error' in e) return { error: e.error };
  const reason = cleanLine(form.get('reason'), 200) || null;
  await db()`
    insert into banned_emails (email_norm, reason, banned_by) values (${e.norm}, ${reason}, ${me.id})
    on conflict (email_norm) do nothing`;
  return { ok: `${e.email} больше нельзя использовать для регистрации` };
}

// ───────── Сбор ─────────

export async function saveEvent(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await staffWith('event');
  if (!me) return { error: 'Нет доступа' };
  const title = String(form.get('title') ?? '').trim().replace(/\s+/g, ' ');
  const startsAt = fromMskInput(String(form.get('when') ?? ''));
  const mode = form.get('mode') === 'new' ? 'new' : 'update';
  if (!title || title.length > 60) return { error: 'Название: от 1 до 60 символов' };
  if (!startsAt) return { error: 'Укажите дату и время' };

  const [current] = await db()<{ id: number }[]>`select id from events order by id desc limit 1`;
  if (mode === 'update' && current) {
    await db()`update events set title = ${title}, starts_at = ${startsAt} where id = ${current.id}`;
  } else {
    await db()`insert into events (title, starts_at, created_by) values (${title}, ${startsAt}, ${me.id})`;
  }
  revalidatePath('/');
  revalidatePath('/admin');
  return { ok: mode === 'new' || !current ? 'Новый сбор создан, список участников пуст' : 'Сбор обновлён' };
}

// ───────── Настройки сайта ─────────

export async function saveLauncherUrl(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await staffWith('settings');
  if (!me) return { error: 'Нет доступа' };
  const url = cleanDownloadUrl(form.get('url'));
  if (url === null) return { error: 'Нужна ссылка, которая начинается с https://' };
  if (url === '') {
    await db()`delete from settings where key = 'launcher_url'`;
  } else {
    await db()`
      insert into settings (key, value) values ('launcher_url', ${url})
      on conflict (key) do update set value = excluded.value, updated_at = now()`;
  }
  revalidatePath('/', 'layout');
  return { ok: url ? 'Ссылка сохранена — кнопка «Скачать лаунчер» видна всем' : 'Ссылка убрана' };
}

const HOST_RE = /^[a-z0-9.-]{3,100}$/i;

/** Почта, с которой сайт отправляет коды. Пароль хранится зашифрованным и обратно не показывается. */
export async function saveMailSettings(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await staffWith('settings');
  if (!me) return { error: 'Нет доступа' };
  const host = cleanLine(form.get('host'), 100);
  const port = Number(form.get('port') ?? 465);
  const user = cleanLine(form.get('user'), 120);
  const from = cleanLine(form.get('from'), 160);
  const pass = String(form.get('pass') ?? '');
  if (!HOST_RE.test(host)) return { error: 'Сервер: например smtp.gmail.com' };
  if (![465, 587, 2525].includes(port)) return { error: 'Порт: 465 или 587' };
  if (!user || user.length > 120) return { error: 'Укажите логин (обычно это адрес почты)' };
  if (from.length > 160) return { error: 'Слишком длинное поле «От кого»' };
  if (pass.length > 200) return { error: 'Слишком длинный пароль' };

  const rows: [string, string][] = [
    ['mail_host', host],
    ['mail_port', String(port)],
    ['mail_user', user],
    ['mail_from', from || `Arrestov <${user}>`],
  ];
  if (pass) {
    const box = encryptSecret(pass.replace(/\s+/g, ''));
    if (!box) return { error: 'На сервере не задан APP_SECRET — пароль негде безопасно хранить' };
    rows.push(['mail_pass', box]);
  }
  for (const [key, value] of rows) {
    await db()`
      insert into settings (key, value) values (${key}, ${value})
      on conflict (key) do update set value = excluded.value, updated_at = now()`;
  }
  revalidatePath('/admin');
  return { ok: 'Сохранено. Отправьте тестовое письмо, чтобы проверить.' };
}

export async function clearMailSettings(): Promise<Res> {
  const me = await staffWith('settings');
  if (!me) return DENIED;
  await db()`delete from settings where key in ('mail_host', 'mail_port', 'mail_user', 'mail_from', 'mail_pass')`;
  revalidatePath('/admin');
  return { ok: true };
}

export async function sendTestMail(): Promise<{ ok: true; to: string } | { ok: false; error: string }> {
  const me = await staffWith('settings');
  if (!me) return DENIED;
  const [row] = await db()<{ email: string | null }[]>`select email from users where id = ${me.id}`;
  if (!row?.email) return { ok: false, error: 'Сначала привяжите почту к своему аккаунту' };
  try {
    await sendMail(row.email, 'Arrestov: тестовое письмо', 'Почта для кодов настроена правильно.');
    return { ok: true, to: row.email };
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    return { ok: false, error: `Не отправилось${msg ? `: ${msg.slice(0, 160)}` : ''}` };
  }
}

/** Приложение Discord для привязки аккаунтов. Секрет хранится зашифрованным и обратно не показывается. */
export async function saveDiscordSettings(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await staffWith('settings');
  if (!me) return { error: 'Нет доступа' };
  const clientId = cleanLine(form.get('client_id'), 25);
  const secret = String(form.get('client_secret') ?? '').trim();
  if (!isClientId(clientId)) return { error: 'Client ID — это число из 17–20 цифр (OAuth2 → Client ID)' };
  if (secret.length > 200 || /\s/.test(secret)) return { error: 'Похоже, секрет скопирован с ошибкой' };
  const [had] = await db()<{ n: number }[]>`select count(*)::int as n from settings where key = 'discord_client_secret'`;
  if (!secret && !had?.n) return { error: 'Вставьте Client Secret' };
  await db()`
    insert into settings (key, value) values ('discord_client_id', ${clientId})
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
  if (secret) {
    const box = encryptSecret(secret);
    if (!box) return { error: 'На сервере не задан APP_SECRET — секрет негде безопасно хранить' };
    await db()`
      insert into settings (key, value) values ('discord_client_secret', ${box})
      on conflict (key) do update set value = excluded.value, updated_at = now()`;
  }
  revalidatePath('/admin');
  revalidatePath('/profile');
  return { ok: 'Сохранено. Проверьте: «Мой профиль» → «Привязать Discord».' };
}

export async function clearDiscordSettings(): Promise<Res> {
  const me = await staffWith('settings');
  if (!me) return DENIED;
  await db()`delete from settings where key in ('discord_client_id', 'discord_client_secret')`;
  revalidatePath('/admin');
  revalidatePath('/profile');
  return { ok: true };
}
