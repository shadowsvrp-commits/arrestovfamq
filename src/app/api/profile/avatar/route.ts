import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth';
import { setAvatar } from '@/lib/avatar';
import { hit, retryAfter } from '@/lib/rate-limit';
import { isSameOrigin } from '@/lib/request';
import { imageUrl } from '@/lib/storage';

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

  const res = await setAvatar(me.id, Buffer.from(await file.arrayBuffer()));
  if ('error' in res) return fail(res.error, res.error.startsWith('Не удалось') ? 502 : 400);
  await hit(bucket);
  revalidatePath('/', 'layout');
  return Response.json({ ok: true, url: imageUrl(res.name) });
}
