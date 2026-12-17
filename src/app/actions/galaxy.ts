'use server';

import { revalidatePath } from 'next/cache';
import { answerLink, fmtCode, normCode, peekLink, revokeToken } from '@/lib/galaxy/server';
import { memberOrNull } from '@/lib/guard';
import { hit, minutesText, retryAfter } from '@/lib/rate-limit';
import { logEvent } from '@/lib/security';

export type LinkState =
  | { step: 'confirm'; code: string; device: string; minutesLeft: number; error?: string }
  | { step: 'done'; ok: string }
  | { step: 'enter'; error?: string; code?: string }
  | undefined;

const WINDOW = 600;
const LIMIT = 10;

/**
 * Подключение игры по коду: сначала показываем, какое устройство просит доступ, потом — «Разрешить» или «Отклонить».
 * Неверные коды считаем: не больше 10 за 10 минут на аккаунт.
 */
export async function gameLinkStep(_prev: LinkState, form: FormData): Promise<LinkState> {
  const me = await memberOrNull();
  if (!me) return { step: 'enter', error: 'Войдите в SHADER и привяжите почту' };
  const raw = String(form.get('code') ?? '');
  const bucket = `glink:u:${me.id}`;
  const wait = await retryAfter(bucket, LIMIT, WINDOW);
  if (wait) return { step: 'enter', code: raw, error: `Слишком много неверных кодов. Попробуйте через ${minutesText(wait)}.` };
  const code = normCode(raw);
  const answer = form.get('answer');
  if (!code) {
    await hit(bucket);
    return { step: 'enter', code: raw, error: 'Код — 8 знаков, как в игре: например, K7QD-4ZPM' };
  }
  if (answer !== 'allow' && answer !== 'deny') {
    const link = await peekLink(code);
    if (!link) {
      await hit(bucket);
      return { step: 'enter', code: raw, error: 'Код не найден или устарел. Запросите новый в игре.' };
    }
    return { step: 'confirm', code: fmtCode(code), device: link.device, minutesLeft: link.minutesLeft };
  }
  const ok = await answerLink(me.id, code, answer === 'allow');
  if (!ok) return { step: 'enter', error: 'Код устарел. Запросите новый в игре.' };
  if (answer === 'allow') {
    await logEvent(me.id, 'game_linked');
    revalidatePath('/shader/link');
    return { step: 'done', ok: 'Готово! Вернитесь в игру — вход выполнится сам через пару секунд.' };
  }
  return { step: 'done', ok: 'Запрос отклонён. Игра не получила доступ.' };
}

/** Отозвать доступ игры на одном устройстве. */
export async function revokeGameDevice(form: FormData): Promise<void> {
  const me = await memberOrNull();
  const id = Number(form.get('id'));
  if (!me || !Number.isSafeInteger(id) || id <= 0) return;
  if (await revokeToken(id, me.id)) await logEvent(me.id, 'game_revoked');
  revalidatePath('/shader/link');
}
