import 'server-only';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { db } from './db';
import { putImage, removeImage } from './storage';

/**
 * Делает из картинки аватар (квадрат 320×320, WebP, без метаданных) и ставит его аккаунту.
 * Старый файл удаляется. Ошибка — строка для человека.
 */
export async function setAvatar(userId: number, input: Buffer): Promise<{ name: string } | { error: string }> {
  let webp: Buffer;
  try {
    const img = sharp(input, { failOn: 'error', limitInputPixels: 50_000_000, animated: false });
    const meta = await img.metadata();
    if (!meta.format || !['jpeg', 'png', 'webp', 'gif'].includes(meta.format)) return { error: 'Файл не похож на картинку' };
    webp = await img.rotate().resize(320, 320, { fit: 'cover', position: 'attention' }).webp({ quality: 84 }).toBuffer();
  } catch {
    return { error: 'Файл не похож на картинку' };
  }
  const name = `av-${randomUUID()}.webp`;
  try {
    await putImage(name, webp);
  } catch {
    return { error: 'Не удалось сохранить фото, попробуйте ещё раз' };
  }
  const [old] = await db()<{ avatar_path: string | null }[]>`
    update users u set avatar_path = ${name} from (select avatar_path from users where id = ${userId}) prev
    where u.id = ${userId} returning prev.avatar_path`;
  if (old?.avatar_path) await removeImage(old.avatar_path).catch(() => {});
  return { name };
}

/** Аватарка сервера SHADER: квадрат 256×256, WebP. Старая удаляется. */
export async function setServerIcon(serverId: number, input: Buffer): Promise<{ name: string } | { error: string }> {
  let webp: Buffer;
  try {
    const img = sharp(input, { failOn: 'error', limitInputPixels: 50_000_000, animated: false });
    const meta = await img.metadata();
    if (!meta.format || !['jpeg', 'png', 'webp', 'gif'].includes(meta.format)) return { error: 'Файл не похож на картинку' };
    webp = await img.rotate().resize(256, 256, { fit: 'cover', position: 'attention' }).webp({ quality: 86 }).toBuffer();
  } catch {
    return { error: 'Файл не похож на картинку' };
  }
  const name = `sv-${randomUUID()}.webp`;
  try {
    await putImage(name, webp);
  } catch {
    return { error: 'Не удалось сохранить картинку, попробуйте ещё раз' };
  }
  const [old] = await db()<{ icon_path: string | null }[]>`
    update sh_servers s set icon_path = ${name} from (select icon_path from sh_servers where id = ${serverId}) prev
    where s.id = ${serverId} returning prev.icon_path`;
  if (old?.icon_path) await removeImage(old.icon_path).catch(() => {});
  return { name };
}

export async function clearServerIcon(serverId: number): Promise<void> {
  const [old] = await db()<{ icon_path: string | null }[]>`
    update sh_servers s set icon_path = null from (select icon_path from sh_servers where id = ${serverId}) prev
    where s.id = ${serverId} returning prev.icon_path`;
  if (old?.icon_path) await removeImage(old.icon_path).catch(() => {});
}
