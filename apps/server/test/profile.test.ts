import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import sharp from 'sharp';
import { api, base, boot, lastLetter, signup } from './helpers.js';

let close: () => Promise<void>;
let a: Awaited<ReturnType<typeof signup>>;
let b: Awaited<ReturnType<typeof signup>>;
before(async () => {
  const { app } = await boot();
  close = () => app.close();
  a = await signup('shadow', 'shadow@example.com');
  b = await signup('frost', 'frost@example.com');
});
after(() => close());

const png = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: '#445566' } }).png().toBuffer();
const form = (buf: Buffer, name = 'pic.png', type = 'image/png') => {
  const f = new FormData();
  f.append('file', new Blob([new Uint8Array(buf)], { type }), name);
  return f;
};

describe('профиль', () => {
  it('правка: имя, о себе, статус, ссылки, оформление, приватность', async () => {
    const r = await api('PATCH', '/me/profile', {
      token: a.token,
      body: {
        displayName: 'Shadow ✦',
        bio: 'Создатель SHADER.\n\n\n\nДвижемся дальше.',
        status: 'dnd',
        statusText: '  Делаю 0.2  ',
        links: [{ label: 'YouTube', url: 'https://youtube.com/@shadows' }],
        accent: '#B9A6FF',
        bannerColor: '#101014',
        frame: 'chrome',
        theme: 'amethyst',
        effect: 'shimmer',
        privacy: { hideLinks: true, hideJoined: true },
      },
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.displayName, 'Shadow ✦');
    assert.equal(r.body.profile.bio, 'Создатель SHADER.\n\nДвижемся дальше.');
    assert.equal(r.body.profile.statusText, 'Делаю 0.2');
    assert.equal(r.body.profile.accent, '#b9a6ff');
    assert.equal(r.body.profile.frame, 'chrome');
    assert.deepEqual(r.body.profile.privacy, { hideLinks: true, hideJoined: true });
  });

  it('отклоняет плохие данные', async () => {
    const bad: [object, RegExp][] = [
      [{ links: [{ label: 'x', url: 'http://insecure.example' }] }, /https/],
      [{ links: [{ label: 'x', url: 'javascript:alert(1)' }] }, /https/],
      [{ links: Array.from({ length: 6 }, () => ({ label: 'x', url: 'https://a.b' })) }, /До 5 ссылок/],
      [{ bio: 'x'.repeat(191) }, /190/],
      [{ accent: 'red' }, /#RRGGBB/],
      [{ frame: 'gold' }, /рамка/],
      [{ status: 'busy' }, /статус/],
      [{ displayName: '' }, /отображаемое имя/i],
    ];
    for (const [body, re] of bad) {
      const r = await api('PATCH', '/me/profile', { token: a.token, body });
      assert.equal(r.status, 400, JSON.stringify(body));
      assert.match(r.body.message, re);
    }
    assert.equal((await api('PATCH', '/me/profile', { body: { bio: 'x' } })).status, 401);
  });

  it('чужая страница учитывает приватность; своя показывает всё', async () => {
    const other = await api('GET', '/users/SHADOW', { token: b.token });
    assert.equal(other.status, 200);
    assert.equal(other.body.username, 'shadow');
    assert.equal(other.body.self, false);
    assert.deepEqual(other.body.profile.links, [], 'links hidden');
    assert.equal(other.body.joinedAt, null, 'join date hidden');
    assert.equal(other.body.profile.privacy, undefined, 'privacy settings are private');
    assert.equal(other.body.profile.presence, 'dnd', 'recently active → shows chosen status');
    assert.equal(other.body.badges[0].code, 'early');
    await api('PATCH', '/me/profile', { token: a.token, body: { status: 'invisible', privacy: { hideBadges: true } } });
    const hidden = await api('GET', '/users/shadow', { token: b.token });
    assert.equal(hidden.body.profile.presence, 'offline', 'invisible looks offline');
    assert.deepEqual(hidden.body.badges, []);
    const self = await api('GET', '/users/shadow', { token: a.token });
    assert.equal(self.body.profile.status, 'invisible');
    assert.equal(self.body.profile.links.length, 1);
    assert.equal((await api('GET', '/users/nobody_xyz', { token: b.token })).status, 404);
    assert.equal((await api('GET', '/users/shadow')).status, 401);
  });
});

describe('аватар и баннер', () => {
  it('картинка перекодируется в WebP нужного размера, старая удаляется', async () => {
    const r = await api('POST', '/me/avatar', { token: a.token, form: form(await png(900, 600)) });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const url = r.body.profile.avatar as string;
    assert.match(url, /\/media\/a\/\d+\/[A-Za-z0-9_-]{16}\.webp$/);
    const path = new URL(url).pathname;
    const img = await fetch(base + path);
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/webp');
    const meta = await sharp(Buffer.from(await img.arrayBuffer())).metadata();
    assert.equal(meta.width, 512);
    assert.equal(meta.height, 512);
    const r2 = await api('POST', '/me/avatar', { token: a.token, form: form(await png(300, 300)) });
    assert.notEqual(r2.body.profile.avatar, url);
    assert.equal((await fetch(base + path)).status, 404, 'old file removed');
    const ban = await api('POST', '/me/banner', { token: a.token, form: form(await png(2000, 1000)) });
    const bm = await sharp(Buffer.from(await (await fetch(base + new URL(ban.body.profile.banner).pathname)).arrayBuffer())).metadata();
    assert.deepEqual([bm.width, bm.height], [1500, 500]);
  });

  it('анимированный аватар остаётся анимированным', async () => {
    const frame = (c: string) => sharp({ create: { width: 64, height: 64, channels: 3, background: c } }).png().toBuffer();
    const gif = await sharp([await frame('#ff0000'), await frame('#00ff00'), await frame('#0000ff')], { join: { animated: true } }).gif().toBuffer();
    const r = await api('POST', '/me/avatar', { token: b.token, form: form(gif, 'a.gif', 'image/gif') });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.profile.avatarAnimated, true);
    const out = await sharp(Buffer.from(await (await fetch(base + new URL(r.body.profile.avatar).pathname)).arrayBuffer()), { animated: true }).metadata();
    assert.equal(out.pages, 3);
  });

  it('не картинка, слишком большой файл, без входа — отказ', async () => {
    const html = Buffer.from('<html><script>alert(1)</script></html>');
    const r1 = await api('POST', '/me/avatar', { token: a.token, form: form(html, 'evil.png', 'image/png') });
    assert.equal(r1.status, 400);
    assert.match(r1.body.message, /не картинка/);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>');
    const r2 = await api('POST', '/me/avatar', { token: a.token, form: form(svg, 'x.svg', 'image/svg+xml') });
    assert.equal(r2.status, 400, 'svg is not accepted');
    const big = Buffer.alloc(9 << 20, 1);
    const r3 = await api('POST', '/me/avatar', { token: a.token, form: form(big, 'big.png') });
    assert.equal(r3.status, 413);
    assert.equal((await api('POST', '/me/avatar', { form: form(await png(10, 10)) })).status, 401);
    const gone = await api('DELETE', '/me/avatar', { token: a.token });
    assert.equal(gone.body.profile.avatar, null);
    assert.equal((await fetch(`${base}/media/a/1/..%2F..%2Fetc%2Fpasswd`)).status, 404);
  });
});

describe('удаление аккаунта', () => {
  it('по паролю: стирает профиль, картинки и сеансы, имя снова свободно', async () => {
    const c = await signup('ghost', 'ghost@example.com');
    const up = await api('POST', '/me/avatar', { token: c.token, form: form(await png(300, 300)) });
    assert.equal(up.status, 200);
    const avatarUrl = new URL(up.body.profile.avatar as string);
    assert.equal((await fetch(base + avatarUrl.pathname)).status, 200);

    const wrong = await api('POST', '/me/delete', { token: c.token, body: { password: 'not-my-password' } });
    assert.equal(wrong.status, 403);
    const ok = await api('POST', '/me/delete', { token: c.token, body: { password: c.password } });
    assert.equal(ok.status, 200);

    assert.equal((await api('GET', '/me', { token: c.token })).status, 401);
    assert.equal((await api('GET', '/users/ghost', { token: a.token })).status, 404);
    assert.equal((await fetch(base + avatarUrl.pathname)).status, 404);
    assert.match(lastLetter('ghost@example.com')?.subject ?? '', /аккаунт удалён/);
    // Имя и почта освободились
    const again = await signup('ghost', 'ghost@example.com');
    assert.equal(again.me.username, 'ghost');
  });
});
