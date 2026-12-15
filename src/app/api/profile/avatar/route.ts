import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import sharp from 'sharp';
import { getCurrentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { hit, retryAfter } from '@/lib/rate-limit';
import { isSameOrigin } from '@/lib/request';
import { imageUrl, putImage, removeImage } from '@/lib/storage';

export const runtime = 'nodejs';

const MAX_BYTES = 4 * 1024 * 1024;
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const fail = (error: string, status = 400) => Response.json({ error }, { status });

/** Аватар профиля: квадрат 320×320 в WebP, без метаданных. */
export async function POST(req: Request) {
  if (!isSameOrigin(req)) return fail('Запрос отклонён', 403);
  const me = await getCurrentUser();
  if (!me) return fail('Войдите в аккаунт', 401);
  const bucket = `avatar:user:${me.id}`;
  if (await retryAfter(bucket, 10, 600)) return fail('Слишком часто, подождите пару минут', 429);
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES + 64 * 1024) return fail('Фото больше 4 МБ', 413);

  let file: FormDataEntryValue | null;
  try {
    file = (await req.formData()).get('avatar');
  } catch {
    return fail('Не удалось прочитать форму');
  }
  if (!(file instanceof File) || file.size === 0) return fail('Выберите фото');
  if (file.size > MAX_BYTES) return fail('Фото больше 4 МБ', 413);
  if (!TYPES.has(file.type)) return fail('Только картинки: JPG, PNG или WebP');

  let webp: Buffer;
  try {
    const img = sharp(Buffer.from(await file.arrayBuffer()), { failOn: 'error', limitInputPixels: 50_000_000 });
    const meta = await img.metadata();
    if (!meta.format || !['jpeg', 'png', 'webp'].includes(meta.format)) return fail('Файл не похож на картинку');
    webp = await img.rotate().resize(320, 320, { fit: 'cover', position: 'attention' }).webp({ quality: 84 }).toBuffer();
  } catch {
    return fail('Файл не похож на картинку');
  }

  const name = `av-${randomUUID()}.webp`;
  try {
    await putImage(name, webp);
  } catch {
    return fail('Не удалось сохранить фото, попробуйте ещё раз', 502);
  }
  const [old] = await db()<{ avatar_path: string | null }[]>`
    update users u set avatar_path = ${name} from (select avatar_path from users where id = ${me.id}) prev
    where u.id = ${me.id} returning prev.avatar_path`;
  if (old?.avatar_path) await removeImage(old.avatar_path).catch(() => {});
  await hit(bucket);
  revalidatePath('/', 'layout');
  return Response.json({ ok: true, url: imageUrl(name) });
}
