const SHRINK_OVER = 3.5 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Готовим картинку к отправке. JPG/PNG/WebP до 3,5 МБ уходят как есть.
 * Всё остальное, что умеет открыть браузер (фото с iPhone, GIF, BMP…), и слишком большие файлы
 * перерисовываем в JPEG. Сервер всё равно проверит и пересохранит файл сам.
 */
export async function prepareImage(file: File): Promise<File> {
  if (TYPES.includes(file.type) && file.size <= SHRINK_OVER) return file;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.86));
  if (!blob) throw new Error('encode');
  return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
}

