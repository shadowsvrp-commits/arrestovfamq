'use server';

import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { memberOrNull } from '@/lib/guard';
import { hit, retryAfter } from '@/lib/rate-limit';
import { can } from '@/lib/staff';
import { parseVideoUrl } from '@/lib/video';
import type { FormState } from './auth';

export async function publishVideo(_prev: FormState, form: FormData): Promise<FormState> {
  const me = await memberOrNull();
  if (!me) return { error: 'Войдите в аккаунт' };
  if (!me.canPublishVideo) return { error: 'Нет доступа к публикации. Его выдаёт админ.' };

  const title = String(form.get('title') ?? '').trim().replace(/\s+/g, ' ');
  const parsed = parseVideoUrl(String(form.get('url') ?? ''));
  const kindChoice = String(form.get('kind') ?? 'auto');
  if (!title) return { error: 'Введите название' };
  if (title.length > 80) return { error: 'Название — до 80 символов' };
  if (!parsed) return { error: 'Нужна ссылка на YouTube или TikTok' };

  let kind = parsed.kind;
  if (parsed.platform === 'youtube' && (kindChoice === 'short' || kindChoice === 'video')) kind = kindChoice;

  const bucket = `video:user:${me.id}`;
  if (await retryAfter(bucket, 10, 3600)) return { error: 'Не больше 10 роликов в час' };

  const [dup] = await db()`select 1 from videos where url = ${parsed.url}`;
  if (dup) return { error: 'Этот ролик уже опубликован' };

  await db()`
    insert into videos (user_id, title, url, platform, kind, external_id)
    values (${me.id}, ${title}, ${parsed.url}, ${parsed.platform}, ${kind}, ${parsed.externalId})`;
  await hit(bucket);
  revalidatePath('/video');
  revalidatePath('/top');
  return { ok: 'Ролик опубликован' };
}

export async function deleteVideo(id: number): Promise<{ ok: boolean; error?: string }> {
  const me = await memberOrNull();
  if (!me) return { ok: false, error: 'Войдите в аккаунт' };
  if (!Number.isSafeInteger(id)) return { ok: false, error: 'Нет такого ролика' };
  const rows = can(me.staffLevel, 'deleteContent')
    ? await db()`delete from videos where id = ${id} returning 1`
    : await db()`delete from videos where id = ${id} and user_id = ${me.id} returning 1`;
  if (rows.length === 0) return { ok: false, error: 'Удалить нельзя' };
  revalidatePath('/video');
  revalidatePath('/top');
  return { ok: true };
}
