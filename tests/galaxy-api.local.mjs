// Проверка API Галактики на локальном сервере: node tests/galaxy-api.local.mjs http://127.0.0.1:3100
// Подтверждение кода имитируется прямо в локальной базе (DATABASE_URL из .env.local) — на проде так нельзя.
import assert from 'node:assert/strict';
import postgres from 'postgres';

process.loadEnvFile('.env.local');
const BASE = process.argv[2] ?? 'http://127.0.0.1:3100';
const NICK = process.argv[3] ?? 'Petr_Senior';
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let token = '';
async function call(method, path, body) {
  const r = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json();
  return { ...j, http: r.status };
}
const step = (s) => console.log('·', s);

try {
  const [{ id: uid }] = await sql`select id from users where lower(nick) = lower(${NICK})`;
  await sql`delete from galaxy_characters where user_id = ${uid}`;
  await sql`delete from game_tokens where user_id = ${uid}`;
  await sql`delete from auth_attempts where bucket like 'glink:%' or bucket like 'gchar:%'`;

  step('без ключа — 401');
  assert.equal((await call('GET', '/api/galaxy/worlds')).http, 401);
  token = 'x'.repeat(43);
  assert.equal((await call('GET', '/api/galaxy/worlds')).code, 'auth');
  token = '';

  step('код входа');
  const link = await call('POST', '/api/galaxy/link', { device: 'PHANTOM CARDS · Тест <b>' });
  assert.equal(link.ok, true);
  assert.match(link.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const [row] = await sql`select device, status from game_links where user_code = ${link.code.replace('-', '')}`;
  assert.equal(row.device, 'PHANTOM CARDS · Тест b');
  assert.equal((await call('POST', '/api/galaxy/link/poll', { secret: link.secret })).status, 'pending');
  assert.equal((await call('POST', '/api/galaxy/link/poll', { secret: link.secret })).status, 'slow_down');
  assert.equal((await call('POST', '/api/galaxy/link/poll', { secret: 'nope' })).status, 'expired');

  step('подтверждение (в базе) и выдача ключа один раз');
  await sql`update game_links set status = 'approved', user_id = ${uid} where user_code = ${link.code.replace('-', '')}`;
  await sleep(2100);
  const p = await fetch(BASE + '/api/galaxy/link/poll', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ secret: link.secret }) }).then((r) => r.json());
  assert.equal(p.status, 'ok', JSON.stringify(p));
  assert.equal(p.nick, NICK);
  token = p.token;
  const again = await fetch(BASE + '/api/galaxy/link/poll', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ secret: link.secret }) }).then((r) => r.json());
  assert.equal(again.status, 'expired');

  step('сессия, миры, карта');
  assert.equal((await call('GET', '/api/galaxy/session')).nick, NICK);
  const w = await call('GET', '/api/galaxy/worlds');
  assert.deepEqual(w.worlds.map((x) => x.id), ['aurora', 'vega']);
  assert.equal(w.worlds[0].mine, null);
  assert.equal(typeof w.worlds[0].load, 'number');
  assert.equal(w.worlds[0].joinable, true);
  assert.ok(w.worlds[0].capacity > 0);
  const m = await call('GET', '/api/galaxy/map');
  assert.ok(m.map.nodes.length >= 8);

  step('пилот: проверка имени, создание, повтор запрещён');
  assert.equal((await call('POST', '/api/galaxy/characters', { world: 'aurora', name: '<x>', origin: 'pilot', hue: 10 })).ok, false);
  assert.equal((await call('POST', '/api/galaxy/characters', { world: 'aurora', name: 'Нова', origin: 'wizard', hue: 10 })).ok, false);
  assert.equal((await call('POST', '/api/galaxy/characters', { world: 'mars', name: 'Нова', origin: 'pilot', hue: 10 })).http, 404);
  assert.equal((await call('POST', '/api/galaxy/characters', { world: 'aurora', name: 'Нова', origin: 'pilot', hue: 10, look: 'robot' })).ok, false);
  assert.equal((await call('POST', '/api/galaxy/characters', { world: 'aurora', name: 'Нова', origin: 'pilot', hue: 10, look: { hair: '<script>' } })).ok, false);
  const LOOK = { v: 2, model: 'human', human: { hair: { cut: 'classic', length: 0.5 } }, skin: '#ffffff', gear: { glow: '#22e4ff' } };
  const created = await call('POST', '/api/galaxy/characters', { world: 'aurora', name: 'Нова Тест', origin: 'miner', hue: 120, look: LOOK });
  assert.equal(created.ok, true, created.error);
  assert.deepEqual(created.pilot.look, LOOK);
  assert.equal(created.pilot.hue, 120);
  assert.equal(created.pilot.location, 'iris-port');
  assert.equal(created.pilot.credits, 500);
  const dup = await call('POST', '/api/galaxy/characters', { world: 'aurora', name: 'Другой', origin: 'miner', hue: 1 });
  assert.equal(dup.http, 409);
  assert.equal((await call('GET', '/api/galaxy/worlds')).worlds[0].mine.name, 'Нова Тест');
  step('внешность: облик и цвет меняются, прогресс — нет');
  const looked = await call('PATCH', '/api/galaxy/characters', { world: 'aurora', look: { ...LOOK, skin: '#d6a47e' }, hue: 300 });
  assert.equal(looked.ok, true, looked.error);
  assert.equal(looked.pilot.look.skin, '#d6a47e');
  assert.equal(looked.pilot.hue, 300);
  assert.equal(looked.pilot.credits, 500);
  assert.equal((await call('PATCH', '/api/galaxy/characters', { world: 'aurora', look: 'x' })).ok, false);
  assert.equal((await call('PATCH', '/api/galaxy/characters', { world: 'aurora', look: { a: 'x'.repeat(7000) } })).ok, false);
  assert.equal((await call('PATCH', '/api/galaxy/characters', { world: 'aurora', hue: 10 })).pilot.look.skin, '#d6a47e');
  assert.equal((await call('PATCH', '/api/galaxy/characters', { world: 'vega', look: LOOK })).code, 'nochar');
  // Во втором мире — отдельный пилот, своё развитие.
  assert.equal((await call('GET', '/api/galaxy/state?world=vega')).code, 'nochar');

  step('миссия с доски, полёт в поле, добыча');
  const st = await call('GET', '/api/galaxy/state?world=aurora');
  assert.equal(st.pilot.station.board.length, 3);
  const offer = st.pilot.station.board[0].offer;
  const acc = await call('POST', '/api/galaxy/act', { world: 'aurora', action: { type: 'accept', offer } });
  assert.equal(acc.ok, true, acc.error);
  assert.equal(acc.pilot.missions.length, 1);
  assert.ok(acc.pilot.missions[0].id > 0);
  assert.equal(acc.pilot.station.board.length, 2);
  assert.equal((await call('POST', '/api/galaxy/act', { world: 'aurora', action: { type: 'accept', offer } })).ok, false);
  assert.equal((await call('POST', '/api/galaxy/act', { world: 'aurora', action: { type: 'mine' } })).ok, false);
  assert.equal((await call('POST', '/api/galaxy/act', { world: 'aurora', action: { type: 'hack', credits: 1e9 } })).http, 400);

  const go = await call('POST', '/api/galaxy/act', { world: 'aurora', action: { type: 'travel', to: 'tears' } });
  assert.equal(go.ok, true, go.error);
  assert.equal(go.pilot.job.kind, 'travel');
  assert.equal((await call('POST', '/api/galaxy/act', { world: 'aurora', action: { type: 'sell', item: 'ore', qty: 1 } })).ok, false);
  await sleep(go.pilot.job.left + 300);
  const there = await call('GET', '/api/galaxy/state?world=aurora');
  assert.equal(there.pilot.location, 'tears');
  assert.ok(there.events.some((e) => e.t === 'arrive'));
  const mine = await call('POST', '/api/galaxy/act', { world: 'aurora', action: { type: 'mine' } });
  assert.equal(mine.ok, true, mine.error);
  // Подделать время нельзя: пока цикл идёт, груза нет.
  assert.equal((await call('GET', '/api/galaxy/state?world=aurora')).pilot.cargo.length, 0);
  // Ускоряем тест: сдвигаем конец цикла в базе (как будто прошло 20 секунд).
  await sql`update galaxy_characters set job_end = now() - interval '1 second' where user_id = ${uid} and world_id = 'aurora'`;
  const mined = await call('GET', '/api/galaxy/state?world=aurora');
  assert.ok(mined.pilot.cargo.length > 0, JSON.stringify(mined.pilot));
  assert.ok(mined.events.some((e) => e.t === 'mined'));

  step('домой и продажа');
  const back = await call('POST', '/api/galaxy/act', { world: 'aurora', action: { type: 'travel', to: 'iris-port' } });
  assert.equal(back.ok, true);
  await sql`update galaxy_characters set job_end = now() - interval '1 second' where user_id = ${uid} and world_id = 'aurora'`;
  const home = await call('GET', '/api/galaxy/state?world=aurora');
  assert.equal(home.pilot.location, 'iris-port');
  const item = home.pilot.cargo[0];
  const sold = await call('POST', '/api/galaxy/act', { world: 'aurora', action: { type: 'sell', item: item.item, qty: item.qty } });
  assert.equal(sold.ok, true, sold.error);
  assert.equal(sold.pilot.credits, 500 + home.pilot.station.prices[item.item] * item.qty);
  const [db] = await sql`select credits from galaxy_characters where user_id = ${uid} and world_id = 'aurora'`;
  assert.equal(Number(db.credits), sold.pilot.credits);

  step('отказ от миссии, кто рядом');
  const ab = await call('POST', '/api/galaxy/act', { world: 'aurora', action: { type: 'abandon', mission: acc.pilot.missions[0].id } });
  assert.equal(ab.ok, true);
  assert.equal(ab.pilot.missions.length, 0);
  assert.ok(Array.isArray(ab.nearby));

  step('ограничение частоты действий');
  await sql`update galaxy_characters set act_count = 60, act_window = now() where user_id = ${uid} and world_id = 'aurora'`;
  assert.equal((await call('POST', '/api/galaxy/act', { world: 'aurora', action: { type: 'stop' } })).http, 429);

  step('выход: ключ отозван на сервере');
  assert.equal((await call('DELETE', '/api/galaxy/session')).ok, true);
  assert.equal((await call('GET', '/api/galaxy/worlds')).http, 401);
  console.log('Всё в порядке.');
} finally {
  await sql.end();
}
