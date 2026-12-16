// SHADER 0.1 — сквозная проверка приложения в браузере против настоящего API.
// Нужны запущенные API (с OUTBOX_DIR — письма складываются в файлы) и интерфейс (pnpm dev:desktop).
//   SHADER_OUTBOX=apps/server/var/outbox APP_URL=http://localhost:1420 API_URL=http://localhost:4000 pnpm e2e
import { createHmac } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const ROOT = resolve(import.meta.dirname, '../..');
const OUT = resolve(ROOT, process.env.SHADER_OUTBOX ?? 'apps/server/var/outbox');
const SHOTS = resolve(ROOT, process.env.E2E_SHOTS ?? 'tests/e2e/shots');
const APP = process.env.APP_URL ?? 'http://localhost:1420';
const API = process.env.API_URL ?? 'http://localhost:4000';
const BRAND = join(ROOT, 'packages/brand/assets');
mkdirSync(SHOTS, { recursive: true });

// TOTP (RFC 6238) — как в приложении-аутентификаторе
const unb32 = (s) => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; for (const ch of s.toUpperCase().replace(/=+$/, '')) bits += A.indexOf(ch).toString(2).padStart(5, '0'); const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); };
const currentStep = () => Math.floor(Date.now() / 30000);
const totpAt = (secret, step) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(step)); const h = createHmac('sha1', unb32(secret)).update(b).digest(); const o = h[h.length - 1] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); };

const tag = Date.now().toString(36).slice(-5);
const U1 = { username: `night_${tag}`, name: 'Ночной Шёпот', email: `night_${tag}@example.test`, password: 'Silver-moon-2026' };
const U2 = { username: `crow_${tag}`, email: `crow_${tag}@example.test`, password: 'Graphite-wing-77' };

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'OK  ' : 'FAIL'} ${m}`); if (!c) fails++; };
const letters = (to) => (existsSync(OUT) ? readdirSync(OUT) : []).sort().map((f) => JSON.parse(readFileSync(join(OUT, f), 'utf8'))).filter((l) => l.to === to);
const codeFor = (to) => { const l = letters(to).reverse().find((x) => /Код SHADER: \d{6}/.test(x.text)); return /Код SHADER: (\d{6})/.exec(l?.text ?? '')?.[1]; };
async function waitCode(to, before) { for (let i = 0; i < 40; i++) { const n = letters(to).length; if (n > before) return codeFor(to); await new Promise((r) => setTimeout(r, 150)); } throw new Error('нет письма для ' + to); }

const browser = await chromium.launch();
const errors = [];
async function ctx() {
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, locale: 'ru-RU' });
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/401|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  return { c, p };
}
const shot = (p, name) => p.screenshot({ path: join(SHOTS, name + '.png') });

// ── 1. Регистрация ──
const { c: A, p } = await ctx();
await p.goto(APP);
ok(await p.locator('.splash').isVisible(), 'заставка показывается при запуске');
await p.getByRole('heading', { name: 'С возвращением' }).waitFor();
await p.locator('.splash').waitFor({ state: 'detached', timeout: 5000 }).then(() => ok(true, 'заставка исчезает'), () => ok(false, 'заставка исчезает'));
await shot(p, '01-login');
await p.getByRole('button', { name: 'Регистрация' }).click();
await p.getByLabel('Имя пользователя').fill(U1.username);
await p.getByLabel('Отображаемое имя').fill(U1.name);
await p.getByLabel('Почта или телефон').fill(U1.email);
await p.getByLabel('Пароль', { exact: true }).fill('qwerty12');
await p.getByRole('button', { name: 'Продолжить' }).click();
await p.getByRole('alert').waitFor();
ok(/легко подобрать|простой/i.test(await p.getByRole('alert').innerText()), 'слабый пароль отклонён: ' + (await p.getByRole('alert').innerText()));
await p.getByLabel('Пароль', { exact: true }).fill(U1.password);
ok((await p.locator('.meter').getAttribute('data-level')) >= '3', 'индикатор надёжности показывает «надёжный»');
await shot(p, '02-register');
let before = letters(U1.email).length;
await p.getByRole('button', { name: 'Продолжить' }).click();
await p.getByRole('heading', { name: 'Подтвердите аккаунт' }).waitFor();
ok((await p.getByText(/Мы отправили код на/).innerText()).includes('*'), 'адрес в подсказке замаскирован');
const code1 = await waitCode(U1.email, before);
await p.getByLabel('Код из письма или SMS: цифра 1').fill('000000');
await p.getByRole('alert').waitFor();
ok(/Неверный код/.test(await p.getByRole('alert').innerText()), 'неверный код отклонён');
await p.getByLabel('Код из письма или SMS: цифра 1').fill(code1);
await p.getByRole('button', { name: 'Главная' }).waitFor({ timeout: 10000 });
ok(await p.getByText(U1.name).first().isVisible(), 'после подтверждения открыт главный экран с именем');
await p.waitForTimeout(400);
await shot(p, '03-home');

// ── 2. Профиль ──
await p.getByRole('button', { name: 'Настройки' }).click();
await p.locator('.settings__nav').getByRole('button', { name: 'Профиль' }).click();
await p.getByRole('heading', { name: 'Профиль' }).waitFor();
await p.getByLabel('Файл аватара').setInputFiles(join(BRAND, 'icon-512.png'));
await p.locator('.editor__preview .avatar img').waitFor({ timeout: 10000 });
ok(/\.webp/.test(await p.locator('.editor__preview .avatar img').getAttribute('src')), 'аватар загружен и перекодирован в WebP');
await p.getByLabel('Файл баннера').setInputFiles(join(BRAND, 'og-1200x630.png'));
await p.locator('.editor__preview .pcard__banner img').waitFor({ timeout: 10000 });
ok(true, 'баннер загружен');
await p.getByLabel('О себе').fill('Тишина — тоже ответ. Играю по ночам, пишу музыку.');
await p.getByLabel('Чем заняты').fill('Собираю SHADER 0.1');
await p.getByRole('button', { name: 'Добавить ссылку' }).click().catch(() => {});
const label0 = p.getByLabel(/Подпись ссылки 1|Подпись/).first();
if (await label0.count()) { await label0.fill('Музыка'); await p.getByLabel(/Адрес ссылки 1|Адрес/).first().fill('javascript:alert(1)'); }
await p.getByLabel('Рамка аватара').selectOption('chrome');
await p.getByLabel('Эффект').selectOption('aurora');
ok(await p.getByText('Есть несохранённые изменения').isVisible(), 'панель сохранения видит изменения');
await p.getByRole('button', { name: 'Сохранить' }).click();
const err = p.getByRole('alert');
await err.waitFor({ timeout: 5000 }).catch(() => {});
ok(await err.count() > 0 && /https/.test(await err.innerText()), 'ссылка javascript: отклонена — ' + (await err.count() ? await err.innerText() : 'нет ошибки'));
await p.getByLabel(/Адрес ссылки 1|Адрес/).first().fill('https://soundcloud.com/night');
await p.getByRole('button', { name: 'Сохранить' }).click();
await p.getByText('Всё сохранено').waitFor();
ok(true, 'профиль сохранён');
await shot(p, '04-profile-editor');
await p.getByRole('button', { name: 'Мой профиль' }).first().click();
await p.locator('.pcard__name').waitFor();
ok((await p.locator('.pcard__name').innerText()) === U1.name, 'страница профиля показывает имя');
ok(await p.locator('.pcard[data-effect="aurora"]').count() === 1, 'эффект профиля применён');
ok(await p.locator('.plinks a[href="https://soundcloud.com/night"]').count() === 1, 'ссылка в профиле');
const rel = await p.locator('.plinks a').first().getAttribute('rel');
ok(/noopener/.test(rel ?? '') && /noreferrer/.test(rel ?? ''), 'внешние ссылки открываются с noopener noreferrer');
await p.waitForTimeout(300);
await shot(p, '05-profile');

// ── 3. Двухфакторная защита ──
await p.getByRole('button', { name: 'Настройки' }).click();
await p.locator('.settings__nav').getByRole('button', { name: 'Безопасность' }).click();
await p.getByRole('button', { name: 'Включить', exact: true }).click();
await p.locator('.qr svg').waitFor();
const secret = (await p.locator('.mfa-setup__secret').innerText()).replace(/\s/g, '');
ok(secret.length >= 32, 'секрет 2FA показан');
await shot(p, '06-mfa-setup');
const step = currentStep();
await p.getByLabel('Код из приложения: цифра 1').fill(totpAt(secret, step));
await p.getByLabel('Пароль от SHADER').fill('wrong-password-1');
await p.getByRole('button', { name: 'Включить защиту' }).click();
await p.getByRole('alert').waitFor();
ok(/пароль/i.test(await p.getByRole('alert').innerText()), 'без верного пароля 2FA не включить');
await p.getByLabel('Пароль от SHADER').fill(U1.password);
await p.getByRole('button', { name: 'Включить защиту' }).click();
await p.getByText('Защита включена.').waitFor({ timeout: 8000 }).catch(async (e) => { await shot(p, 'debug-mfa'); console.log('ALERT:', await p.getByRole('alert').allInnerTexts()); throw e; });
const recovery = await p.locator('.recovery__codes code').allInnerTexts();
ok(recovery.length === 10 && recovery.every((c) => /^[a-z0-9]{4}-[a-z0-9]{4}$/.test(c)), `выданы резервные коды (${recovery.length})`);
await shot(p, '07-recovery');
await p.getByRole('button', { name: 'Готово, коды сохранил' }).click();
await p.getByText('Двухфакторная защита — включена').waitFor();
await p.waitForTimeout(300);
await shot(p, '08-security');

// ── 4. Оформление: экономия ресурсов и тема ──
await p.locator('.settings__nav').getByRole('button', { name: 'Оформление' }).click();
await p.getByText('Режим экономии ресурсов').click();
ok((await p.locator('html').getAttribute('data-effects')) === 'off', 'режим экономии выключает эффекты');
const anim = await p.evaluate(() => getComputedStyle(document.querySelector('.side__link')).transitionDuration);
ok(/^0s|^0\.0+1s|1e-0/.test(anim) || anim === '0s', 'в режиме экономии анимации отключены (' + anim + ')');
await p.getByText('Режим экономии ресурсов').click();
await p.getByRole('radio', { name: /Аметист/ }).click().catch(() => p.locator('.theme-swatch').nth(1).click());
const theme = await p.locator('html').getAttribute('data-theme');
ok(theme && theme !== 'silver' && theme !== 'graphite', 'тема переключилась: ' + theme);
await shot(p, '09-appearance');
await p.locator('.theme-swatch').first().click();

// ── 5. Выход и вход с 2FA (резервный код) ──
await p.getByRole('button', { name: 'Выйти' }).click();
await p.getByRole('heading', { name: 'С возвращением' }).waitFor();
await p.getByLabel('Почта, телефон или имя пользователя').fill(U1.username.toUpperCase());
await p.getByLabel('Пароль', { exact: true }).fill(U1.password);
await p.getByRole('button', { name: 'Войти', exact: true }).click();
await p.getByRole('heading', { name: 'Двухфакторная защита' }).waitFor();
ok(true, 'вход по имени (без учёта регистра) просит код 2FA');
await shot(p, '10-mfa-login');
await p.getByRole('button', { name: /Резервный код/ }).click();
await p.getByLabel('Резервный код').fill(recovery[0]);
await p.getByRole('button', { name: 'Войти' }).click();
await p.getByRole('button', { name: 'Главная' }).waitFor();
ok(true, 'вход по резервному коду');
await p.getByRole('button', { name: 'Выйти' }).click();
await p.getByLabel('Почта, телефон или имя пользователя').fill(U1.email);
await p.getByLabel('Пароль', { exact: true }).fill(U1.password);
await p.getByRole('button', { name: 'Войти', exact: true }).click();
await p.getByRole('button', { name: /Резервный код/ }).click();
await p.getByLabel('Резервный код').fill(recovery[0]);
await p.getByRole('button', { name: 'Войти' }).click();
await p.getByRole('alert').waitFor();
ok(/Неверный код/.test(await p.getByRole('alert').innerText()), 'резервный код одноразовый');
// новый шаг TOTP (старый уже использован при включении)
while (currentStep() === step) await new Promise((r) => setTimeout(r, 500));
await p.getByRole('button', { name: 'Ввести код из приложения' }).click();
await p.getByLabel('Код из приложения: цифра 1').fill(totpAt(secret, currentStep()));
await p.getByRole('button', { name: 'Главная' }).waitFor();
ok(true, 'вход по коду из приложения');

// ── 6. Второй человек: новое устройство, поиск, приватность ──
const reg = await fetch(API + '/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: U2.username, displayName: 'Ворон', contact: U2.email, password: U2.password }) }).then((r) => r.json());
const ver = await fetch(API + '/auth/register/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ticket: reg.ticket, code: codeFor(U2.email) }) });
ok(ver.status === 200, 'второй аккаунт создан через API');
const { c: B, p: q } = await ctx();
await q.goto(APP);
await q.getByLabel('Почта, телефон или имя пользователя').fill(U2.email);
await q.getByLabel('Пароль', { exact: true }).fill(U2.password);
before = letters(U2.email).length;
await q.getByRole('button', { name: 'Войти', exact: true }).click();
await q.getByRole('heading', { name: 'Новое устройство' }).waitFor();
ok(true, 'вход с нового устройства требует код');
await q.getByLabel('Код из письма или SMS: цифра 1').fill(await waitCode(U2.email, before));
await q.getByRole('button', { name: 'Главная' }).waitFor();
await new Promise((r) => setTimeout(r, 300));
ok(letters(U2.email).some((l) => /нов(ое|ого) устройств/i.test(l.subject + l.text)), 'на почту пришло предупреждение о входе с нового устройства');
await q.getByLabel('Поиск по SHADER').fill('@' + U1.username);
await q.getByLabel('Поиск по SHADER').press('Enter');
await q.locator('.pcard__name').waitFor();
ok((await q.locator('.pcard__name').innerText()) === U1.name, 'поиск открывает чужой профиль');
ok(await q.locator('.pill[data-presence="online"]').count() === 1, 'чужой профиль показывает «в сети»');
await q.waitForTimeout(300);
await shot(q, '11-other-profile');
// первый скрывает статус и ссылки
await p.getByRole('button', { name: 'Настройки' }).click();
await p.locator('.settings__nav').getByRole('button', { name: 'Приватность' }).click();
await p.getByText('Скрыть статус активности').click();
await p.getByText('Скрыть ссылки').click();
await p.waitForTimeout(800);
await q.reload();
await q.getByRole('button', { name: 'Главная' }).waitFor();
await q.getByLabel('Поиск по SHADER').fill(U1.username);
await q.getByLabel('Поиск по SHADER').press('Enter');
await q.locator('.pcard__name').waitFor();
ok(await q.locator('.pill[data-presence="online"]').count() === 0, 'скрытый статус не виден другим');
ok(await q.locator('.plinks a').count() === 0, 'скрытые ссылки не видны другим');
const raw = await fetch(API + '/users/' + U1.username, { headers: { authorization: 'Bearer ' + (await q.evaluate(() => localStorage.getItem('shader:session'))) } }).then((r) => r.json());
ok(!JSON.stringify(raw).includes(U1.email) && !('email' in raw), 'публичный профиль не отдаёт почту');
await q.getByLabel('Поиск по SHADER').fill('no_such_user_zz');
await q.getByLabel('Поиск по SHADER').press('Enter');
await q.getByText('Пользователь не найден').waitFor();
ok(true, 'несуществующий профиль — понятное сообщение');

// ── 7. Устройства: завершить сеанс на другом ──
await p.locator('.settings__nav').getByRole('button', { name: 'Безопасность' }).click();
await p.getByText('Активные устройства').waitFor();
await p.waitForTimeout(300);
const sessionsCount = await p.locator('.row--sub[data-current], .row--sub:has(button:text("Завершить"))').count();
ok(sessionsCount >= 1, 'список устройств показан');
await p.getByText('История входов').click().catch(() => {});
await p.waitForTimeout(300);
await shot(p, '12-sessions');

// ── 8. Узкое окно ──
await p.setViewportSize({ width: 960, height: 640 });
await p.getByRole('button', { name: 'Главная' }).click();
await p.waitForTimeout(300);
const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
ok(!overflow, 'нет горизонтальной прокрутки в окне 960×640');
await shot(p, '13-narrow');

// ── 9. Удаление аккаунта второго человека ──
await q.getByRole('button', { name: 'Настройки' }).click();
await q.locator('.settings__nav').getByRole('button', { name: 'Аккаунт' }).click();
await q.getByRole('button', { name: 'Удалить…' }).click();
const dlg = q.locator('dialog[open]');
await dlg.getByLabel('Пароль', { exact: true }).fill(U2.password);
ok(await dlg.getByRole('button', { name: 'Удалить навсегда' }).isDisabled(), 'без подтверждения кнопка удаления неактивна');
await dlg.getByText('Понимаю, что удаление нельзя отменить').click();
await q.screenshot({ path: join(SHOTS, '14-delete.png') });
await dlg.getByRole('button', { name: 'Удалить навсегда' }).click();
await q.getByRole('heading', { name: 'С возвращением' }).waitFor();
ok(true, 'после удаления — экран входа');
await q.getByLabel('Почта, телефон или имя пользователя').fill(U2.email);
await q.getByLabel('Пароль', { exact: true }).fill(U2.password);
await q.getByRole('button', { name: 'Войти', exact: true }).click();
await q.getByRole('alert').waitFor();
ok(/Неверный логин или пароль/.test(await q.getByRole('alert').innerText()), 'удалённый аккаунт не входит');
ok(letters(U2.email).some((l) => /аккаунт удалён/.test(l.subject)), 'письмо об удалении');

ok(errors.length === 0, 'нет ошибок в консоли' + (errors.length ? ':\n  ' + errors.join('\n  ') : ''));
await browser.close();
console.log(fails ? `\n${fails} FAIL` : '\nALL OK');
process.exit(fails ? 1 : 0);
