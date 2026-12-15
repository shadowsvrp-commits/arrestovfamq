import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import sharp from 'sharp';
import { getCurrentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { caseNo } from '@/lib/format';
import { hit, retryAfter } from '@/lib/rate-limit';
import { isSameOrigin } from '@/lib/request';
import { canArrest } from '@/lib/roles';
import { isServer } from '@/lib/servers';
import { putImage, removeImage } from '@/lib/storage';
import { cleanLine } from '@/lib/text';

export const runtime = 'nodejs';

const MAX_BYTES = 4 * 1024 * 1024;
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const fail = (error: string, status = 400) => Response.json({ error }, { status });

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return fail('Запрос отклонён', 403);
  const me = await getCurrentUser();
  if (!me) return fail('Войдите в аккаунт', 401);
  if (!canArrest(me.role)) return fail('Оформлять аресты могут Senior и выше', 403);

  const bucket = `arrest:user:${me.id}`;
  if (await retryAfter(bucket, 20, 600)) return fail('Слишком много дел подряд, подождите пару минут', 429);
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES + 64 * 1024) return fail('Скрин больше 4 МБ', 413);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail('Не удалось прочитать форму');
  }
  const server = form.get('server');
  const staticId = String(form.get('static') ?? '').trim();
  const file = form.get('shot');
  const suspect = cleanLine(form.get('suspect'), 40);
  const reason = cleanLine(form.get('reason'), 200);

  if (suspect.length < 2) return fail('Укажите, кого задержали');
  if (suspect.length > 40) return fail('Имя — максимум 40 символов');
  if (reason.length < 2) return fail('Напишите, как и за что');
  if (reason.length > 200) return fail('Как и за что — максимум 200 символов');
  if (!isServer(server)) return fail('Выберите сервер');
  if (!/^\d{1,7}$/.test(staticId)) return fail('Статик — от 1 до 7 цифр');
  if (!(file instanceof File) || file.size === 0) return fail('Прикрепите скрин');
  if (file.size > MAX_BYTES) return fail('Скрин больше 4 МБ', 413);
  if (!TYPES.has(file.type)) return fail('Только картинки: JPG, PNG или WebP');

  // Перекодируем в WebP: так файл гарантированно картинка, а метаданные (EXIF, геометки) стираются.
  let webp: Buffer;
  try {
    const img = sharp(Buffer.from(await file.arrayBuffer()), { failOn: 'error', limitInputPixels: 50_000_000 });
    const meta = await img.metadata();
    if (!meta.format || !['jpeg', 'png', 'webp'].includes(meta.format)) return fail('Файл не похож на картинку');
    webp = await img
      .rotate()
      .resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    return fail('Файл не похож на картинку');
  }

  const name = `${randomUUID()}.webp`;
  try {
    await putImage(name, webp);
  } catch {
    return fail('Не удалось сохранить скрин, попробуйте ещё раз', 502);
  }

  let id: number;
  try {
    const [row] = await db()<{ id: number }[]>`
      insert into arrests (server, static_id, suspect_name, reason, image_path, officer_id)
      values (${server}, ${staticId}, ${suspect}, ${reason}, ${name}, ${me.id})
      returning id`;
    id = row!.id;
  } catch {
    await removeImage(name);
    return fail('Не удалось сохранить дело', 500);
  }

  await hit(bucket);
  revalidatePath('/');
  revalidatePath('/top');
  return Response.json({ ok: true, id, caseNo: caseNo(id) });
}
