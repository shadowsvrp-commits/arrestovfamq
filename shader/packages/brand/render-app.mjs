// Знак и иконки для приложения SHADER (сайт + программа для Windows), в высоком качестве.
// Запуск: node render-app.mjs <папка сайта> <папка лаунчера>
// Крупные размеры — объёмный хром; 16–48 px — чёткий плоский знак (объём на таких размерах превращается в кашу).
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { svgPath } from './bat.mjs';

const [site, launcher] = process.argv.slice(2);
if (!site || !launcher) throw new Error('node render-app.mjs <сайт> <лаунчер>');
const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.woff2': 'font/woff2', '.png': 'image/png' };
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '');
  const file = join(here, path);
  if (!file.startsWith(here) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.goto(`${base}/render.html`);
await page.waitForFunction(() => window.ready === true);
const shot = async (opts) => Buffer.from((await page.evaluate((o) => window.renderBat(o), opts)).split(',')[1], 'base64');
const out = (...p) => {
  const f = join(...p);
  mkdirSync(dirname(f), { recursive: true });
  return f;
};

// 1) Объёмный знак без фона — фон главной страницы, заставка, шапка. Рендер вдвое крупнее прежнего.
const mark = await sharp(await shot({ width: 4800, height: 2000, fit: 0.94 })).trim({ threshold: 1 }).png().toBuffer();
for (const w of [2400, 1200, 600, 320, 160]) {
  await sharp(mark).resize({ width: w, kernel: 'lanczos3' }).webp({ quality: 94, alphaQuality: 100, smartSubsample: true }).toFile(out(site, 'public/shader', `bat-3d-${w}.webp`));
}
await sharp(mark).resize({ width: 900 }).webp({ quality: 94, alphaQuality: 100 }).toFile(out(launcher, 'ui/bat-3d.webp'));

// 2) Иконка: графитовая плитка, знак крупнее (почти во всю ширину), мягкое свечение за ним.
const S = 1024;
const tile = (full = false) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2a2b31"/><stop offset=".5" stop-color="#131418"/><stop offset="1" stop-color="#07070a"/>
    </linearGradient>
    <radialGradient id="h" cx=".5" cy=".46" r=".5">
      <stop offset="0" stop-color="#ffffff" stop-opacity=".22"/><stop offset=".55" stop-color="#ffffff" stop-opacity=".05"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="e" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity=".34"/><stop offset=".35" stop-color="#ffffff" stop-opacity=".05"/><stop offset=".85" stop-color="#ffffff" stop-opacity=".04"/><stop offset="1" stop-color="#ffffff" stop-opacity=".16"/>
    </linearGradient>
  </defs>
  ${full
    ? `<rect width="${S}" height="${S}" fill="url(#g)"/><rect width="${S}" height="${S}" fill="url(#h)"/>`
    : `<rect x="32" y="32" width="960" height="960" rx="224" fill="url(#g)"/>
  <rect x="32" y="32" width="960" height="960" rx="224" fill="url(#h)"/>
  <rect x="35" y="35" width="954" height="954" rx="221" fill="none" stroke="url(#e)" stroke-width="6"/>`}
</svg>`);
const iconBat = await sharp(await shot({ width: 3200, height: 1600, tiltX: -0.5, fit: 0.97 })).trim({ threshold: 1 }).png().toBuffer();
const placed = async (width, full = false) => {
  const b = await sharp(iconBat).resize({ width, kernel: 'lanczos3' }).png().toBuffer();
  const m = await sharp(b).metadata();
  return sharp(tile(full))
    .composite([{ input: b, left: Math.round((S - m.width) / 2), top: Math.round((S - m.height) / 2) + 8 }])
    .png()
    .toBuffer();
};
const icon = await placed(860);
const maskable = await placed(700, true); // знак внутри безопасной зоны (80 %)

// 3) Маленькие размеры: плоский знак с серебряным градиентом, почти во всю плитку.
const small = (px) => {
  const w = 1000 * 0.94; // ширина знака в единицах viewBox (1000 = плитка)
  const k = w / 1000;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 1000 1000">
  <defs>
    <linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#d4d7dd"/><stop offset="1" stop-color="#9aa0a9"/></linearGradient>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#26272c"/><stop offset="1" stop-color="#0b0b0e"/></linearGradient>
  </defs>
  <rect x="0" y="0" width="1000" height="1000" rx="${px <= 16 ? 180 : 220}" fill="url(#g)"/>
  <g transform="translate(500 ${500 - (300 * k) / 2 + 6}) scale(${k})"><path d="${svgPath()}" fill="url(#s)"/></g>
</svg>`);
};

const png = (buf, s) => sharp(buf).resize(s, s, { kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toBuffer();
const sized = async (s) => (s <= 48 ? sharp(small(s)).png().toBuffer() : png(icon, s));

// Сайт
writeFileSync(out(site, 'src/app/apple-icon.png'), await png(await placed(860, true), 180));
writeFileSync(out(site, 'public/icons/icon-192.png'), await png(icon, 192));
writeFileSync(out(site, 'public/icons/icon-512.png'), await png(icon, 512));
writeFileSync(out(site, 'public/icons/maskable-512.png'), await png(maskable, 512));
writeFileSync(
  out(site, 'src/app/icon.svg'),
  small(64).toString().replace(/width="64" height="64" /, ''),
);

// Программа для Windows: PNG для сборки и ICO со своими картинками на каждый размер
writeFileSync(out(launcher, 'build/icon.png'), await png(icon, 1024));
const icoSizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const imgs = await Promise.all(icoSizes.map(sized));
const head = Buffer.alloc(6 + 16 * imgs.length);
head.writeUInt16LE(0, 0);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(imgs.length, 4);
let offset = head.length;
imgs.forEach((img, i) => {
  const s = icoSizes[i];
  const e = 6 + 16 * i;
  head.writeUInt8(s >= 256 ? 0 : s, e);
  head.writeUInt8(s >= 256 ? 0 : s, e + 1);
  head.writeUInt16LE(1, e + 4); // planes
  head.writeUInt16LE(32, e + 6); // bpp
  head.writeUInt32LE(img.length, e + 8);
  head.writeUInt32LE(offset, e + 12);
  offset += img.length;
});
writeFileSync(out(launcher, 'build/icon.ico'), Buffer.concat([head, ...imgs]));

// 4) Превью для ссылок 1200×630
const og = await browser.newPage({ viewport: { width: 1200, height: 630 } });
const markData = (await sharp(mark).resize({ width: 1100 }).png().toBuffer()).toString('base64');
await og.goto(`${base}/render.html`);
await og.setContent(`<!doctype html><html><head><style>
  @font-face { font-family: Unb; src: url(${base}/node_modules/@fontsource-variable/unbounded/files/unbounded-latin-wght-normal.woff2) format('woff2'); }
  @font-face { font-family: Man; src: url(${base}/node_modules/@fontsource-variable/manrope/files/manrope-cyrillic-wght-normal.woff2) format('woff2'); unicode-range: U+0400-045F; }
  @font-face { font-family: Man; src: url(${base}/node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2) format('woff2'); }
  html,body{margin:0;width:1200px;height:630px;overflow:hidden}
  body{position:relative;background:radial-gradient(70% 70% at 50% 42%,#26272d 0%,#0e0f12 55%,#060607 100%);display:grid;place-items:center;font-family:Man,sans-serif}
  img{position:absolute;left:50%;top:44%;width:1100px;transform:translate(-50%,-50%);opacity:.5;filter:drop-shadow(0 30px 60px rgba(0,0,0,.7))}
  .t{position:relative;text-align:center}
  h1{margin:0;font:700 128px/1 Unb,sans-serif;letter-spacing:.16em;padding-left:.16em;background:linear-gradient(180deg,#fff 10%,#dadde2 45%,#8d929b 62%,#eef0f2 92%);-webkit-background-clip:text;color:transparent;filter:drop-shadow(0 10px 30px rgba(0,0,0,.6))}
  p{margin:22px 0 0;color:#b4b8bf;font-size:27px;font-weight:600;letter-spacing:.02em}
</style></head><body><img src="data:image/png;base64,${markData}"><div class="t"><h1>SHADER</h1><p>Серверы и голос · Документы · Памятка · Состав</p></div></body></html>`);
await og.evaluate(() => document.fonts.ready);
await og.waitForTimeout(200);
writeFileSync(out(site, 'src/app/opengraph-image.jpg'), await sharp(await og.screenshot()).jpeg({ quality: 88, mozjpeg: true }).toBuffer());

await browser.close();
server.close();
console.log('Готово');
