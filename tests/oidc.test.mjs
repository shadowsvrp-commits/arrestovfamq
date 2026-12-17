import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { androidBuildAllowed, ANDROID_BUILD, buildAllowed, GAME_BUILD, GITHUB_ISSUER, verifyGithubToken } from '../src/lib/oidc.ts';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const keys = async () => [jwk];
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const now = Date.parse('2026-12-17T12:00:00Z');
const t = Math.floor(now / 1000);

const good = {
  iss: GITHUB_ISSUER,
  aud: ANDROID_BUILD.audience,
  iat: t - 5,
  nbf: t - 5,
  exp: t + 300,
  repository: 'shadowsvrp-commits/arrestov',
  repository_id: '1497516036',
  repository_owner_id: '300860355',
  ref: 'refs/heads/main',
  workflow_ref: 'shadowsvrp-commits/arrestov/.github/workflows/android.yml@refs/heads/main',
  event_name: 'push',
  runner_environment: 'github-hosted',
};

function jwt(claims, { key = privateKey, head = { alg: 'RS256', kid: 'k1', typ: 'JWT' } } = {}) {
  const data = `${b64(head)}.${b64(claims)}`;
  return `${data}.${sign('RSA-SHA256', Buffer.from(data), key).toString('base64url')}`;
}
const check = (token) => verifyGithubToken(token, ANDROID_BUILD.audience, keys, now);

test('настоящий токен сборки проходит', async () => {
  const c = await check(jwt(good));
  assert.ok(c);
  assert.equal(androidBuildAllowed(c), true);
});

test('подпись чужим ключом, испорченная подпись, alg none — нет', async () => {
  assert.equal(await check(jwt(good, { key: other.privateKey })), null);
  const tok = jwt(good);
  assert.equal(await check(tok.slice(0, -4) + (tok.endsWith('AAAA') ? 'BBBB' : 'AAAA')), null);
  assert.equal(await check(`${b64({ alg: 'none', kid: 'k1' })}.${b64(good)}.`), null);
  assert.equal(await check(jwt(good, { head: { alg: 'HS256', kid: 'k1' } })), null);
  assert.equal(await check(jwt(good, { head: { alg: 'RS256', kid: 'nope' } })), null);
  assert.equal(await check('not.a.jwt'), null);
  assert.equal(await check('x'.repeat(9000)), null);
});

test('издатель, адресат и срок', async () => {
  assert.equal(await check(jwt({ ...good, iss: 'https://evil.example' })), null);
  assert.equal(await check(jwt({ ...good, aud: 'something-else' })), null);
  assert.ok(await check(jwt({ ...good, aud: ['x', ANDROID_BUILD.audience] })));
  assert.equal(await check(jwt({ ...good, exp: t - 1 })), null);
  assert.equal(await check(jwt({ ...good, nbf: t + 600 })), null);
  assert.equal(await check(jwt({ ...good, exp: undefined })), null);
});

test('незнакомый kid — ключи перечитываются один раз', async () => {
  let calls = 0;
  const rotating = async (fresh) => { calls++; return fresh ? [jwk] : []; };
  assert.ok(await verifyGithubToken(jwt(good), ANDROID_BUILD.audience, rotating, now));
  assert.equal(calls, 2);
});

test('ключ подписи — только сборке android.yml из main на серверах GitHub', () => {
  assert.equal(androidBuildAllowed(good), true);
  assert.equal(androidBuildAllowed({ ...good, event_name: 'workflow_dispatch' }), true);
  for (const bad of [
    { repository: 'someone/arrestov' },
    { repository_id: '1' },
    { repository_owner_id: '2' },
    { ref: 'refs/heads/dev' },
    { ref: 'refs/pull/1/merge' },
    { workflow_ref: 'shadowsvrp-commits/arrestov/.github/workflows/build.yml@refs/heads/main' },
    { workflow_ref: 'shadowsvrp-commits/arrestov/.github/workflows/android.yml@refs/heads/dev' },
    { event_name: 'pull_request' },
    { event_name: 'pull_request_target' },
    { runner_environment: 'self-hosted' },
  ]) assert.equal(androidBuildAllowed({ ...good, ...bad }), false, JSON.stringify(bad));
});

test('выпуск игры в магазин — только release.yml игры из main', () => {
  const game = {
    ...good,
    aud: GAME_BUILD.audience,
    repository: 'shadowsvrp-commits/phantom-cards',
    repository_id: '1500496706',
    workflow_ref: 'shadowsvrp-commits/phantom-cards/.github/workflows/release.yml@refs/heads/main',
  };
  assert.equal(buildAllowed(game, GAME_BUILD), true);
  // Сборка Android не может выложить игру, и наоборот.
  assert.equal(buildAllowed(good, GAME_BUILD), false);
  assert.equal(androidBuildAllowed(game), false);
  for (const bad of [
    { repository_id: '1497516036' },
    { workflow_ref: 'shadowsvrp-commits/phantom-cards/.github/workflows/other.yml@refs/heads/main' },
    { ref: 'refs/heads/feature' },
    { event_name: 'pull_request' },
    { runner_environment: 'self-hosted' },
  ]) assert.equal(buildAllowed({ ...game, ...bad }, GAME_BUILD), false, JSON.stringify(bad));
});
