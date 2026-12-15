// Картинки бренда из исходников в assets/brand (баннер и ава семьи):
// баннер для главной, логотип для сайта и лаунчера, значки (favicon, телефон, Windows)
// и картинка-превью для ссылок в Discord.
// Запуск: node scripts/make-brand.mjs
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const SRC_BANNER = 'assets/brand/banner.png';
const SRC_LOGO = 'assets/brand/logo.png';
const BG = '#08080a';
// Клон открытого репозитория лаунчера (arrestov-launcher). Нет папки — значки лаунчера пропускаем.
const LAUNCHER = process.env.LAUNCHER_DIR || '../arrestov-launcher';
const withLauncher = existsSync(`${LAUNCHER}/package.json`);

await mkdir('public/brand', { recursive: true });
await mkdir('public/icons', { recursive: true });

/**
 * Ава нарисована на чёрном. Делаем чёрное прозрачным, а цвета «вытягиваем» обратно:
 * на тёмном фоне знак выглядит ровно как в оригинале, но без чёрного квадрата вокруг.
 */
async function transparentLogo() {
  const { data, info } = await sharp(SRC_LOGO).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0, j = 0; i < data.length; i += 3, j += 4) {
    const a = Math.max(data[i], data[i + 1], data[i + 2]);
    if (a < 6) continue; // шум на чёрном фоне — полностью прозрачный
    out[j] = Math.round((data[i] * 255) / a);
    out[j + 1] = Math.round((data[i + 1] * 255) / a);
    out[j + 2] = Math.round((data[i + 2] * 255) / a);
    out[j + 3] = a;
  }
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}
const logo = await transparentLogo();

// Логотип для сайта и лаунчера
for (const size of [96, 192, 384, 768]) {
  await writeFile(`public/brand/logo-${size}.webp`, await sharp(logo).resize(size, size).webp({ quality: 90, alphaQuality: 100 }).toBuffer());
}
if (withLauncher) {
  await writeFile(`${LAUNCHER}/ui/logo.webp`, await sharp(logo).resize(384, 384).webp({ quality: 90, alphaQuality: 100 }).toBuffer());
}

// Баннер в трёх размерах — телефон берёт меньший
for (const width of [800, 1280, 1983]) {
  await writeFile(`public/brand/banner-${width}.webp`, await sharp(SRC_BANNER).resize({ width }).webp({ quality: 84 }).toBuffer());
}

/** Знак на тёмном квадрате; `round` — скруглённые прозрачные углы, как у значка приложения. */
async function icon(size, scale, round = false) {
  const inner = Math.round(size * scale);
  let img = sharp({ create: { width: size, height: size, channels: 4, background: BG } }).composite([
    { input: await sharp(logo).resize(inner, inner).toBuffer(), gravity: 'center' },
  ]);
  if (round) {
    const r = Math.round(size * 0.22);
    const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" fill="#fff"/></svg>`);
    img = sharp(await img.png().toBuffer()).composite([{ input: mask, blend: 'dest-in' }]);
  }
  return img.png().toBuffer();
}

/** .ico из PNG-картинок (так умеет Windows Vista и новее). */
function ico(images) {
  const head = Buffer.alloc(6 + images.length * 16);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, data }, i) => {
    const e = 6 + i * 16;
    head.writeUInt8(size >= 256 ? 0 : size, e);
    head.writeUInt8(size >= 256 ? 0 : size, e + 1);
    head.writeUInt8(0, e + 2);
    head.writeUInt8(0, e + 3);
    head.writeUInt16LE(1, e + 4);
    head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(data.length, e + 8);
    head.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.data)]);
}

// Значки сайта: вкладка браузера, iPhone, Android (PWA)
await writeFile('src/app/icon.png', await icon(64, 0.94, true));
await writeFile('src/app/apple-icon.png', await icon(180, 0.84));
await writeFile('public/icons/icon-192.png', await icon(192, 0.86));
await writeFile('public/icons/icon-512.png', await icon(512, 0.86));
// Android обрезает значок кругом — знак уменьшен, чтобы ножки «A» не срезало
await writeFile('public/icons/maskable-512.png', await icon(512, 0.62));

// Значок лаунчера (Windows)
if (withLauncher) {
  await mkdir(`${LAUNCHER}/build`, { recursive: true });
  await writeFile(`${LAUNCHER}/build/icon.png`, await icon(512, 0.9, true));
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  await writeFile(`${LAUNCHER}/build/icon.ico`, ico(await Promise.all(sizes.map(async (size) => ({ size, data: await icon(size, 0.94, true) })))));
} else {
  console.log(`Папки лаунчера ${LAUNCHER} нет — его значки пропущены`);
}

// Превью ссылки (Discord, Telegram): баннер по центру тёмной картинки 1200×630
const og = await sharp(SRC_BANNER).resize({ width: 1200 }).toBuffer();
await writeFile(
  'src/app/opengraph-image.jpg',
  await sharp({ create: { width: 1200, height: 630, channels: 3, background: BG } })
    .composite([{ input: og, gravity: 'center' }])
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer(),
);

console.log('Картинки бренда готовы');
