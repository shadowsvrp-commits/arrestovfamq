import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { api, boot, lastCode, lastLetter, letters, newIp, signup } from './helpers.js';

let close: () => Promise<void>;
let totp: typeof import('../src/auth/totp.js');
before(async () => {
  const { app } = await boot();
  close = () => app.close();
  totp = await import('../src/auth/totp.js');
});
after(() => close());

describe('регистрация', () => {
  it('по почте: код, аккаунт, сеанс, значок «Первая волна»', async () => {
    const ip = newIp();
    const s = await api('POST', '/auth/register', { ip, body: { username: 'Shadow', displayName: '  Shadow  ', contact: 'Shadow@Example.com', password: 'Strong-pass-42' } });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    assert.match(s.body.sentTo, /^s\*+@example\.com$/);
    assert.equal(s.body.ticket.length >= 20, true);
    // неверный код
    const bad = await api('POST', '/auth/register/verify', { ip, body: { ticket: s.body.ticket, code: '000000' } });
    assert.equal(bad.status, 400);
    assert.match(bad.body.message, /Осталось попыток: 4/);
    const v = await api('POST', '/auth/register/verify', { ip, body: { ticket: s.body.ticket, code: lastCode('shadow@example.com') } });
    assert.equal(v.status, 200, JSON.stringify(v.body));
    assert.match(v.body.token, /^shd_/);
    assert.match(v.body.deviceToken, /^dev_/);
    assert.equal(v.body.me.username, 'Shadow');
    assert.equal(v.body.me.displayName, 'Shadow');
    assert.equal(v.body.me.email, 'shadow@example.com');
    assert.deepEqual(v.body.me.badges.map((b: { code: string }) => b.code), ['early']);
    // билет одноразовый
    const again = await api('POST', '/auth/register/verify', { ip, body: { ticket: s.body.ticket, code: lastCode('shadow@example.com') } });
    assert.equal(again.status, 400);
    const me = await api('GET', '/me', { token: v.body.token });
    assert.equal(me.status, 200);
    assert.equal(me.body.username, 'Shadow');
  });

  it('по телефону (+7…)', async () => {
    const ip = newIp();
    const s = await api('POST', '/auth/register', { ip, body: { username: 'frost', displayName: 'Frost', contact: '8 (912) 345-67-89', password: 'Ice-cold-2026' } });
    assert.equal(s.status, 200, JSON.stringify(s.body));
    assert.equal(s.body.sentTo, '+7 *** ***-**-89');
    const v = await api('POST', '/auth/register/verify', { ip, body: { ticket: s.body.ticket, code: lastCode('+79123456789') } });
    assert.equal(v.status, 200);
    assert.equal(v.body.me.phone, '+79123456789');
    assert.equal(v.body.me.email, null);
  });

  it('проверяет имя, пароль и занятые данные', async () => {
    const ip = newIp();
    const cases: [object, RegExp][] = [
      [{ username: 'ab', displayName: 'x', contact: 'a@b.cd', password: 'Strong-pass-42' }, /от 3 символов/],
      [{ username: 'bad name', displayName: 'x', contact: 'a@b.cd', password: 'Strong-pass-42' }, /латиница/],
      [{ username: 'admin', displayName: 'x', contact: 'a@b.cd', password: 'Strong-pass-42' }, /занято системой/],
      [{ username: 'okname', displayName: 'x', contact: 'not-an-email', password: 'Strong-pass-42' }, /почту или номер/],
      [{ username: 'okname', displayName: 'x', contact: 'a@b.cd', password: 'short' }, /от 8 символов/],
      [{ username: 'okname', displayName: 'x', contact: 'a@b.cd', password: 'password123' }, /легко подобрать/],
      [{ username: 'okname', displayName: 'x', contact: 'a@b.cd', password: 'okname-is-me' }, /имя пользователя/],
      [{ username: 'SHADOW', displayName: 'x', contact: 'new@b.cd', password: 'Strong-pass-42' }, /уже занято/],
      [{ username: 'other', displayName: 'x', contact: 'SHADOW@example.com', password: 'Strong-pass-42' }, /уже есть аккаунт/],
      [{ username: 'okname', displayName: '‮​', contact: 'a@b.cd', password: 'Strong-pass-42' }, /отображаемое имя/],
    ];
    for (const [body, re] of cases) {
      const r = await api('POST', '/auth/register', { ip, body });
      assert.ok(r.status === 400 || r.status === 409, `${JSON.stringify(body)} → ${r.status}`);
      assert.match(r.body.message, re);
    }
  });

  it('пять неверных кодов сжигают билет; повторная отправка — не чаще минуты', async () => {
    const ip = newIp();
    const s = await api('POST', '/auth/register', { ip, body: { username: 'neon', displayName: 'Neon', contact: 'neon@example.com', password: 'Bright-lights-9' } });
    const r = await api('POST', '/auth/code/resend', { ip, body: { ticket: s.body.ticket } });
    assert.equal(r.status, 429);
    assert.match(r.body.message, /через \d+ сек/);
    for (let i = 0; i < 4; i++) assert.equal((await api('POST', '/auth/register/verify', { ip, body: { ticket: s.body.ticket, code: '111111' } })).status, 400);
    const last = await api('POST', '/auth/register/verify', { ip, body: { ticket: s.body.ticket, code: '111111' } });
    assert.match(last.body.message, /Запросите новый код/);
    const late = await api('POST', '/auth/register/verify', { ip, body: { ticket: s.body.ticket, code: lastCode('neon@example.com') } });
    assert.equal(late.status, 400);
  });
});

describe('вход', () => {
  it('знакомое устройство — сразу, новое — по коду и с предупреждением', async () => {
    const u = await signup('nexus', 'nexus@example.com');
    const known = await api('POST', '/auth/login', { ip: u.ip, body: { login: 'NEXUS@example.com', password: u.password, deviceToken: u.deviceToken } });
    assert.equal(known.status, 200);
    assert.equal(known.body.step, 'done');
    assert.equal(known.body.deviceToken, undefined);

    const byName = await api('POST', '/auth/login', { ip: u.ip, body: { login: 'nexus', password: u.password, deviceToken: u.deviceToken } });
    assert.equal(byName.body.step, 'done');

    const ip2 = newIp();
    const fresh = await api('POST', '/auth/login', { ip: ip2, body: { login: 'nexus', password: u.password }, client: 'SHADER Desktop 0.1; Windows 11' });
    assert.equal(fresh.body.step, 'device');
    assert.match(fresh.body.sentTo, /^n\*+@example\.com$/);
    const ok = await api('POST', '/auth/login/device', { ip: ip2, body: { ticket: fresh.body.ticket, code: lastCode('nexus@example.com') }, client: 'SHADER Desktop 0.1; Windows 11' });
    assert.equal(ok.body.step, 'done');
    assert.match(ok.body.deviceToken, /^dev_/);
    const warn = lastLetter('nexus@example.com');
    assert.match(warn!.subject, /Вход с нового устройства/);
    assert.match(warn!.text, /Windows 11/);
    const n = await api('GET', '/me/notifications', { token: ok.body.token });
    assert.equal(n.body.unread, 1);
    assert.match(n.body.items[0].title, /нового устройства/);
  });

  it('неверный пароль и несуществующий логин дают одну и ту же ошибку', async () => {
    const ip = newIp();
    const a = await api('POST', '/auth/login', { ip, body: { login: 'nexus', password: 'wrong-password' } });
    const b = await api('POST', '/auth/login', { ip, body: { login: 'nobody_here', password: 'wrong-password' } });
    assert.equal(a.status, 401);
    assert.deepEqual(a.body, b.body);
  });

  it('ограничивает подбор пароля и предупреждает владельца', async () => {
    const u = await signup('vortex', 'vortex@example.com');
    let last;
    for (let i = 0; i < 11; i++) last = await api('POST', '/auth/login', { ip: newIp(), body: { login: 'vortex', password: `guess-${i}-xxxx` } });
    assert.equal(last!.status, 429);
    assert.ok(Number(last!.headers.get('retry-after')) > 0);
    assert.ok(letters('vortex@example.com').some((l) => /неудачных попыток/.test(l.subject)));
    // правильный пароль во время блокировки тоже не проходит
    const blocked = await api('POST', '/auth/login', { ip: newIp(), body: { login: 'vortex', password: u.password, deviceToken: u.deviceToken } });
    assert.equal(blocked.status, 429);
  });
});

describe('двухфакторная защита', () => {
  it('включение, вход с кодом, защита от повтора, резервные коды, выключение', async () => {
    const u = await signup('demon', 'demon@example.com');
    const setup = await api('POST', '/me/mfa/setup', { token: u.token });
    assert.equal(setup.status, 200);
    assert.match(setup.body.url, /^otpauth:\/\/totp\/SHADER%3Ademon\?secret=/);
    assert.match(setup.body.qr, /^<svg/);
    const secret = setup.body.secret as string;
    // Повторные и одновременные запросы настройки отдают тот же ключ
    const again = await Promise.all([1, 2].map(() => api('POST', '/me/mfa/setup', { token: u.token })));
    assert.deepEqual(again.map((r) => r.body.secret), [secret, secret]);
    const wrongPass = await api('POST', '/me/mfa/enable', { token: u.token, body: { code: totp.totpAt(secret, totp.currentStep()), password: 'nope-nope-nope' } });
    assert.equal(wrongPass.status, 403);
    const on = await api('POST', '/me/mfa/enable', { token: u.token, body: { code: totp.totpAt(secret, totp.currentStep()), password: u.password } });
    assert.equal(on.status, 200, JSON.stringify(on.body));
    assert.equal(on.body.recoveryCodes.length, 10);
    assert.match(on.body.recoveryCodes[0], /^[a-z0-9]{4}-[a-z0-9]{4}$/);

    const l1 = await api('POST', '/auth/login', { ip: u.ip, body: { login: 'demon', password: u.password, deviceToken: u.deviceToken } });
    assert.equal(l1.body.step, 'mfa');
    const bad = await api('POST', '/auth/login/mfa', { ip: u.ip, body: { ticket: l1.body.ticket, code: '000000' } });
    assert.equal(bad.status, 400);
    // следующий шаг, чтобы не совпасть с кодом, которым включали
    const code = totp.totpAt(secret, totp.currentStep() + 1);
    const ok = await api('POST', '/auth/login/mfa', { ip: u.ip, body: { ticket: l1.body.ticket, code } });
    assert.equal(ok.body.step, 'done', JSON.stringify(ok.body));
    assert.equal(ok.body.deviceToken, undefined, 'known device stays known');

    const l2 = await api('POST', '/auth/login', { ip: u.ip, body: { login: 'demon', password: u.password, deviceToken: u.deviceToken } });
    const replay = await api('POST', '/auth/login/mfa', { ip: u.ip, body: { ticket: l2.body.ticket, code } });
    assert.equal(replay.status, 400, 'the same code is not accepted twice');
    const rc = await api('POST', '/auth/login/mfa', { ip: u.ip, body: { ticket: l2.body.ticket, code: on.body.recoveryCodes[0].toUpperCase() } });
    assert.equal(rc.body.step, 'done');
    assert.ok(letters('demon@example.com').some((l) => /резервный код/.test(l.subject)));
    const l3 = await api('POST', '/auth/login', { ip: u.ip, body: { login: 'demon', password: u.password, deviceToken: u.deviceToken } });
    const reuse = await api('POST', '/auth/login/mfa', { ip: u.ip, body: { ticket: l3.body.ticket, code: on.body.recoveryCodes[0] } });
    assert.equal(reuse.status, 400, 'recovery code is single use');

    // новое устройство + 2FA: второй фактор подтверждает и устройство
    const l4 = await api('POST', '/auth/login', { ip: newIp(), body: { login: 'demon', password: u.password } });
    assert.equal(l4.body.step, 'mfa');
    const nd = await api('POST', '/auth/login/mfa', { ip: newIp(), body: { ticket: l4.body.ticket, code: on.body.recoveryCodes[1] } });
    assert.match(nd.body.deviceToken, /^dev_/);

    const regen = await api('POST', '/me/mfa/recovery', { token: u.token, body: { password: u.password } });
    assert.equal(regen.body.recoveryCodes.length, 10);
    const off = await api('POST', '/me/mfa/disable', { token: u.token, body: { password: u.password, code: regen.body.recoveryCodes[0] } });
    assert.equal(off.status, 200);
    const l5 = await api('POST', '/auth/login', { ip: u.ip, body: { login: 'demon', password: u.password, deviceToken: u.deviceToken } });
    assert.equal(l5.body.step, 'done');
  });
});

describe('восстановление и смена пароля', () => {
  it('не выдаёт, есть ли аккаунт; меняет пароль и закрывает все сеансы', async () => {
    const u = await signup('raven', 'raven@example.com');
    const ip = newIp();
    const ghost = await api('POST', '/auth/reset', { ip, body: { contact: 'ghost@example.com' } });
    const real = await api('POST', '/auth/reset', { ip, body: { contact: 'raven@example.com' } });
    assert.equal(ghost.status, 200);
    assert.deepEqual(Object.keys(ghost.body).sort(), Object.keys(real.body).sort());
    assert.equal(lastLetter('ghost@example.com'), null, 'nothing sent to unknown address');
    const weak = await api('POST', '/auth/reset/verify', { ip, body: { ticket: real.body.ticket, code: lastCode('raven@example.com'), password: '123' } });
    assert.equal(weak.status, 400);
    const ok = await api('POST', '/auth/reset/verify', { ip, body: { ticket: real.body.ticket, code: lastCode('raven@example.com'), password: 'Brand-new-pass-7' } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal((await api('GET', '/me', { token: u.token })).status, 401, 'old session closed');
    const login = await api('POST', '/auth/login', { ip, body: { login: 'raven', password: 'Brand-new-pass-7', deviceToken: u.deviceToken } });
    assert.equal(login.body.step, 'done');

    const t = login.body.token;
    const second = await api('POST', '/auth/login', { ip, body: { login: 'raven', password: 'Brand-new-pass-7', deviceToken: u.deviceToken } });
    const wrong = await api('POST', '/me/password', { token: t, body: { current: 'not-it-at-all', next: 'Another-pass-8' } });
    assert.equal(wrong.status, 403);
    const ch = await api('POST', '/me/password', { token: t, body: { current: 'Brand-new-pass-7', next: 'Another-pass-8' } });
    assert.equal(ch.body.closedSessions, 1);
    assert.equal((await api('GET', '/me', { token: t })).status, 200, 'current session kept');
    assert.equal((await api('GET', '/me', { token: second.body.token })).status, 401, 'other session closed');
  });
});

describe('сеансы, история, контакты', () => {
  it('список сеансов, завершение, история входов', async () => {
    const u = await signup('glyph', 'glyph@example.com');
    const other = await api('POST', '/auth/login', { ip: u.ip, body: { login: 'glyph', password: u.password, deviceToken: u.deviceToken }, client: 'SHADER Desktop 0.1; macOS' });
    const list = await api('GET', '/me/sessions', { token: u.token });
    assert.equal(list.body.length, 2);
    assert.equal(list.body.filter((s: { current: boolean }) => s.current).length, 1);
    const mac = list.body.find((s: { client: string }) => s.client.includes('macOS'));
    assert.equal(mac.ip, u.ip);
    assert.equal((await api('DELETE', `/me/sessions/${mac.id}`, { token: u.token })).status, 200);
    assert.equal((await api('GET', '/me', { token: other.body.token })).status, 401);
    assert.equal((await api('DELETE', `/me/sessions/${mac.id}`, { token: u.token })).status, 404);
    const h = await api('GET', '/me/history', { token: u.token });
    const kinds = h.body.map((e: { kind: string }) => e.kind);
    for (const k of ['register', 'login', 'session_revoked']) assert.ok(kinds.includes(k), k);
    // чужой токен и мусор
    assert.equal((await api('GET', '/me', { token: 'shd_' + 'x'.repeat(43) })).status, 401);
    assert.equal((await api('GET', '/me')).status, 401);
    const out = await api('POST', '/auth/logout', { token: u.token });
    assert.equal(out.status, 200);
    assert.equal((await api('GET', '/me', { token: u.token })).status, 401);
  });

  it('второй способ связи: добавить телефон, убрать почту, оповестить старый адрес', async () => {
    const u = await signup('echo', 'echo@example.com');
    const start = await api('POST', '/me/contact', { token: u.token, body: { value: '+7 999 111-22-33', password: u.password } });
    assert.equal(start.status, 200, JSON.stringify(start.body));
    const done = await api('POST', '/me/contact/verify', { token: u.token, body: { ticket: start.body.ticket, code: lastCode('+79991112233') } });
    assert.equal(done.body.phone, '+79991112233');
    assert.equal(done.body.phoneVerified, true);
    const taken = await api('POST', '/me/contact', { token: u.token, body: { value: 'nexus@example.com', password: u.password } });
    assert.equal(taken.status, 409);
    const change = await api('POST', '/me/contact', { token: u.token, body: { value: 'echo2@example.com', password: u.password } });
    await api('POST', '/me/contact/verify', { token: u.token, body: { ticket: change.body.ticket, code: lastCode('echo2@example.com') } });
    assert.ok(letters('echo@example.com').some((l) => /контакт изменён/.test(l.subject)), 'old email warned');
    const rm = await api('POST', '/me/contact/remove', { token: u.token, body: { kind: 'email', password: u.password } });
    assert.equal(rm.body.email, null);
    const rmLast = await api('POST', '/me/contact/remove', { token: u.token, body: { kind: 'phone', password: u.password } });
    assert.equal(rmLast.status, 400);
    assert.match(rmLast.body.message, /единственный способ связи/);
    const byPhone = await api('POST', '/auth/login', { ip: u.ip, body: { login: '89991112233', password: u.password, deviceToken: u.deviceToken } });
    assert.equal(byPhone.body.step, 'done');
  });
});

describe('ключи доступа', () => {
  it('выдаёт параметры и отклоняет поддельный ответ', async () => {
    const u = await signup('pk_user', 'pk@example.com');
    const o = await api('POST', '/me/passkeys/options', { token: u.token });
    assert.equal(o.status, 200);
    assert.equal(o.body.rp.name, 'SHADER');
    assert.ok(o.body.challenge.length > 20);
    const bad = await api('POST', '/me/passkeys', { token: u.token, body: { response: { id: 'x', rawId: 'x', type: 'public-key', response: {} } } });
    assert.equal(bad.status, 400);
    const lo = await api('POST', '/auth/passkey/options', { ip: newIp() });
    assert.ok(lo.body.ticket && lo.body.options.challenge);
    const lv = await api('POST', '/auth/passkey/verify', { ip: newIp(), body: { ticket: lo.body.ticket, response: { id: 'unknown', rawId: 'unknown', type: 'public-key', response: {} } } });
    assert.equal(lv.status, 401);
  });
});
