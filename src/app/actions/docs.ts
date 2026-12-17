'use server';

import { randomInt } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import sharp from 'sharp';
import { db } from '@/lib/db';
import { buildDoc, CODE_ALPHABET, docTitle, draftValues, missing, normCode, sanitizeDraft } from '@/lib/docs';
import { memberOrNull } from '@/lib/guard';
import { isLawServer } from '@/lib/laws-meta';
import { hit, minutesText, retryAfter } from '@/lib/rate-limit';
import { can } from '@/lib/staff';

type Result = { ok: true; code: string } | { ok: false; error: string };

const newCode = () => Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');

/** Нарисованная подпись: только PNG, пересобираем через sharp, чтобы в базу не попало ничего, кроме картинки. */
async function cleanSignature(v: unknown): Promise<string | null> {
  if (typeof v !== 'string' || v.length > 300_000) return null;
  const m = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(v);
  if (!m) return null;
  try {
    const out = await sharp(Buffer.from(m[1], 'base64'), { limitInputPixels: 4_000_000 })
      .resize({ width: 600, height: 220, fit: 'inside', withoutEnlargement: true })
      .png({ compressionLevel: 9, palette: true, colours: 32 })
      .toBuffer();
    const url = `data:image/png;base64,${out.toString('base64')}`;
    return url.length <= 90_000 ? url : null;
  } catch {
    return null;
  }
}

/** Внести документ в реестр сервера Majestic. Раздел (суд, прокуратура…) — по ведомству на бланке. */
export async function registerDocument(input: unknown, signature: unknown, server: unknown): Promise<Result> {
  const me = await memberOrNull();
  if (!me) return { ok: false, error: 'Войдите и подтвердите почту, чтобы вести реестр' };
  if (!isLawServer(server)) return { ok: false, error: 'Выберите сервер Majestic' };
  const draft = sanitizeDraft(input);
  if (!draft) return { ok: false, error: 'Неверные данные документа' };
  const values = draftValues(draft);
  const gaps = missing(draft.tpl, values);
  if (gaps.length) return { ok: false, error: `Заполните: ${gaps.join(', ')}` };

  const bucket = `doc:${me.id}`;
  const wait = await retryAfter(bucket, 20, 3600);
  if (wait) return { ok: false, error: `Слишком много документов подряд. Попробуйте через ${minutesText(wait)}` };

  let sig: string | null = null;
  if (draft.sig === 'draw') {
    sig = await cleanSignature(signature);
    if (!sig) return { ok: false, error: 'Подпись не читается — нарисуйте её заново' };
  }

  const doc = buildDoc(draft.tpl, values);
  const title = `${docTitle(doc)}${doc.sub ? ` — ${doc.sub}` : ''}`.slice(0, 240);
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = newCode();
    const rows = await db()`
      insert into documents (code, author_id, tpl, style, title, data, signature, server, section)
      values (${code}, ${me.id}, ${draft.tpl}, ${draft.style}, ${title}, ${db().json(draft)}, ${sig}, ${server}, ${doc.org})
      on conflict (code) do nothing
      returning id`;
    if (rows.length) {
      await hit(bucket);
      revalidatePath('/laws/ogp', 'layout');
      return { ok: true, code };
    }
  }
  return { ok: false, error: 'Не удалось выдать номер, попробуйте ещё раз' };
}

/** Отозвать: автор или модератор (с уровня Moderator). Документ остаётся в реестре с пометкой. */
export async function revokeDocument(raw: string): Promise<{ ok: boolean; error?: string }> {
  const me = await memberOrNull();
  const code = normCode(raw);
  if (!me || !code) return { ok: false, error: 'Нет доступа' };
  const [d] = await db()<{ author_id: number | null }[]>`select author_id from documents where code = ${code}`;
  if (!d) return { ok: false, error: 'Документ не найден' };
  if (Number(d.author_id) !== me.id && !can(me.staffLevel, 'deleteContent')) return { ok: false, error: 'Отозвать может только автор или модератор' };
  await db()`update documents set revoked_at = now(), revoked_by = ${me.id} where code = ${code} and revoked_at is null`;
  revalidatePath('/laws/ogp');
  revalidatePath(`/d/${code}`);
  return { ok: true };
}

/** Удалить из реестра совсем (оскорбления, спам): только модераторы. */
export async function deleteDocument(raw: string): Promise<{ ok: boolean; error?: string }> {
  const me = await memberOrNull();
  const code = normCode(raw);
  if (!me || !code || !can(me.staffLevel, 'deleteContent')) return { ok: false, error: 'Нет доступа' };
  await db()`delete from documents where code = ${code}`;
  revalidatePath('/laws/ogp');
  revalidatePath(`/d/${code}`);
  return { ok: true };
}

/**
 * «Исполнено»: автор документа или модератор отмечает, что постановление выполнено.
 * Лист в реестре перерисовывается с печатью «ИСПОЛНЕНО», в реестре сервера меняется статус.
 */
export async function setExecuted(raw: string, done: boolean, note?: unknown): Promise<{ ok: boolean; error?: string }> {
  const me = await memberOrNull();
  const code = normCode(raw);
  if (!me || !code) return { ok: false, error: 'Нет доступа' };
  const [d] = await db()<{ author_id: number | null; revoked_at: Date | null }[]>`select author_id, revoked_at from documents where code = ${code}`;
  if (!d) return { ok: false, error: 'Документ не найден' };
  if (Number(d.author_id) !== me.id && !can(me.staffLevel, 'deleteContent')) return { ok: false, error: 'Отметить может только автор или модератор' };
  if (d.revoked_at) return { ok: false, error: 'Документ отозван' };
  const text = typeof note === 'string' ? note.trim().replace(/\s+/g, ' ').slice(0, 300) : '';
  if (done) {
    await db()`update documents set executed_at = now(), executed_by = ${me.id}, executed_note = ${text || null} where code = ${code}`;
  } else {
    await db()`update documents set executed_at = null, executed_by = null, executed_note = null where code = ${code}`;
  }
  revalidatePath('/laws/ogp', 'layout');
  revalidatePath(`/d/${code}`);
  return { ok: true };
}
