// Иконки из логотипа: для установки сайта на телефон (PWA) и для лаунчера (Windows .ico).
// Запуск: node scripts/make-icons.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const MARK = `
  <defs><mask id="c" maskUnits="userSpaceOnUse"><rect width="64" height="64" fill="#fff"/><path d="M-2 47 66 25" stroke="#000" stroke-width="3.4"/></mask></defs>
  <path mask="url(#c)" fill="#b9bdc5" fill-rule="evenodd" d="M25 9h12l19 47H44l-3.6-9.5H21.6L18 56H6Zm6 12.5-6.7 17.3h13.4Z"/>
  <path fill="#f5c518" d="M52 4c.8 5.6 2.4 7.2 8 8-5.6.8-7.2 2.4-8 8-.8-5.6-2.4-7.2-8-8 5.6-.8 7.2-2.4 8-8Z"/>`;

/** Скруглённая плитка с прозрачными углами — как значок на сайте. */
const tile = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#171a22"/>${MARK}</svg>`;
/** Квадрат без прозрачности; знак уменьшен, чтобы влезть в «безопасный круг» Android. */
const square = (scale) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#0A0B0F"/>` +
  `<g transform="translate(32 32) scale(${scale}) translate(-32 -32)">${MARK}</g></svg>`;

const png = (svg, size) => sharp(Buffer.from(svg), { density: 72 * Math.ceil(size / 64) * 2 }).resize(size, size).png().toBuffer();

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

await mkdir('public/icons', { recursive: true });
await mkdir('launcher/build', { recursive: true });
await writeFile('public/icons/icon-192.png', await png(square(0.8), 192));
await writeFile('public/icons/icon-512.png', await png(square(0.8), 512));
await writeFile('public/icons/maskable-512.png', await png(square(0.66), 512));
await writeFile('src/app/apple-icon.png', await png(square(0.8), 180));
await writeFile('launcher/build/icon.png', await png(tile, 512));
const sizes = [16, 24, 32, 48, 64, 128, 256];
await writeFile('launcher/build/icon.ico', ico(await Promise.all(sizes.map(async (size) => ({ size, data: await png(tile, size) })))));
console.log('Иконки готовы');
