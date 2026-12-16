// Рендер знака SHADER: объёмная хромированная летучая мышь, иконка приложения, превью для ссылок.
// Запуск: pnpm brand   (нужен Chromium от Playwright)
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { svgPath } from './bat.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'assets');
mkdirSync(out, { recursive: true });
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.woff2': 'font/woff2', '.png': 'image/png', '.css': 'text/css' };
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

// 1) Знак без фона: для сайта, заставки и шапки
const mark = await sharp(await shot({ width: 2400, height: 1000, fit: 0.94 })).trim({ threshold: 1 }).png().toBuffer();
await sharp(mark).toFile(join(out, 'bat-3d.png'));
for (const w of [1200, 600, 320, 160]) {
  await sharp(mark).resize({ width: w }).webp({ quality: 92, alphaQuality: 100 }).toFile(join(out, `bat-3d-${w}.webp`));
}

// 2) Иконка приложения: графитовый квадрат со скруглением, знак чуть наклонён к зрителю
const S = 1024;
const bg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#25262b"/><stop offset=".55" stop-color="#121316"/><stop offset="1" stop-color="#08080a"/>
    </linearGradient>
    <radialGradient id="h" cx=".5" cy=".38" r=".55">
      <stop offset="0" stop-color="#ffffff" stop-opacity=".16"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="e" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity=".22"/><stop offset=".4" stop-color="#ffffff" stop-opacity=".04"/><stop offset="1" stop-color="#ffffff" stop-opacity=".1"/>
    </linearGradient>
  </defs>
  <rect x="40" y="40" width="944" height="944" rx="216" fill="url(#g)"/>
  <rect x="40" y="40" width="944" height="944" rx="216" fill="url(#h)"/>
  <rect x="42" y="42" width="940" height="940" rx="214" fill="none" stroke="url(#e)" stroke-width="4"/>
</svg>`);
const iconBat = await sharp(await shot({ width: 2000, height: 1000, tiltX: -0.42, fit: 0.96 })).trim({ threshold: 1 }).resize({ width: 800 }).png().toBuffer();
const ib = await sharp(iconBat).metadata();
const icon = await sharp(bg)
  .composite([{ input: iconBat, left: Math.round((S - ib.width) / 2), top: Math.round((S - ib.height) / 2) + 10 }])
  .png()
  .toBuffer();
await sharp(icon).toFile(join(out, 'icon-1024.png'));
for (const s of [512, 256, 192, 128, 64, 32]) await sharp(icon).resize(s, s).png().toFile(join(out, `icon-${s}.png`));

// 3) Плоский знак: иконка во вкладке и места, где объём не нужен
const flat = (fill) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-500 0 1000 300" fill="${fill}"><path d="${svgPath()}"/></svg>\n`;
writeFileSync(join(out, 'bat.svg'), flat('currentColor'));
writeFileSync(
  join(out, 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#111215"/><g transform="translate(32 21) scale(.056)"><path transform="translate(0 0)" d="${svgPath()}" fill="#dfe2e8"/></g></svg>\n`,
);

// 4) Превью для ссылок 1200×630: знак, слово SHADER и девиз
const og = await browser.newPage({ viewport: { width: 1200, height: 630 } });
const markData = (await sharp(mark).resize({ width: 760 }).png().toBuffer()).toString('base64');
await og.goto(`${base}/render.html`);
await og.setContent(`<!doctype html><html><head><style>
  @font-face { font-family: Unb; src: url(${base}/node_modules/@fontsource-variable/unbounded/files/unbounded-cyrillic-wght-normal.woff2) format('woff2'); unicode-range: U+0400-045F; }
  @font-face { font-family: Unb; src: url(${base}/node_modules/@fontsource-variable/unbounded/files/unbounded-latin-wght-normal.woff2) format('woff2'); }
  @font-face { font-family: Man; src: url(${base}/node_modules/@fontsource-variable/manrope/files/manrope-cyrillic-wght-normal.woff2) format('woff2'); unicode-range: U+0400-045F; }
  @font-face { font-family: Man; src: url(${base}/node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2) format('woff2'); }
  html,body{margin:0;width:1200px;height:630px;overflow:hidden}
  body{background:radial-gradient(80% 70% at 50% 38%,#24252b 0%,#0d0e11 55%,#060607 100%);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;font-family:Man,sans-serif}
  img{width:520px;filter:drop-shadow(0 24px 40px rgba(0,0,0,.6))}
  h1{margin:6px 0 0;font:700 92px/1 Unb,sans-serif;letter-spacing:.14em;padding-left:.14em;background:linear-gradient(180deg,#fff 10%,#d7dae0 45%,#8d929b 62%,#e9ebee 92%);-webkit-background-clip:text;color:transparent}
  p{margin:0;color:#a7abb3;font-size:26px;font-weight:600;letter-spacing:.3em;text-transform:uppercase}
</style></head><body><img src="data:image/png;base64,${markData}"><h1>SHADER</h1><p>Общайся · Играй · Создавай</p></body></html>`);
await og.evaluate(() => document.fonts.ready);
await og.waitForTimeout(150);
await og.screenshot({ path: join(out, 'og-1200x630.png') });

await browser.close();
server.close();
console.log('Готово:', out);
