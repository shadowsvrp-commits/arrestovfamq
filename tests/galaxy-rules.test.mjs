// Правила Галактики: node --test tests/ (Node 22+ сам понимает TypeScript без типов).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as R from '../src/lib/galaxy/rules.ts';

const T0 = Date.UTC(2026, 11, 17, 12, 0, 0);
const pilot = (over = {}) => ({ id: 7, ...R.newChar('aurora', 'Тест', 'pilot', 200), ...over });
const ok = (r) => {
  assert.equal(r.ok, true, r.error);
  return r.c;
};
const run = (c, a, now, seed = 1) => ok(R.act(R.settle(c, now).c, a, now, seed));

test('карта связная, у каждой точки есть сектор, у станций — рынок, у полей — добыча', () => {
  const all = R.routesFrom(R.START_NODE, 99);
  for (const n of R.NODES) {
    assert.ok(all.has(n.id), `нет пути до ${n.id}`);
    assert.ok(R.sectorOf(n.id), `нет сектора у ${n.id}`);
    if (n.kind === 'station') assert.ok(n.market);
    else assert.ok(n.yields?.length);
  }
  for (const [a, b] of R.LANES) assert.ok(R.nodeById(a) && R.nodeById(b));
});

test('новый пилот: старт на Ирис-Порте, 500 кредитов, первый уровень', () => {
  const c = pilot();
  assert.equal(c.location, 'iris-port');
  assert.equal(c.credits, R.START_CREDITS);
  assert.equal(c.level, 1);
  assert.match('Тест', R.NAME_RE);
  assert.doesNotMatch('<script>', R.NAME_RE);
  assert.doesNotMatch('ab', R.NAME_RE);
});

test('полёт идёт по времени сервера и завершается сам', () => {
  let c = run(pilot(), { type: 'travel', to: 'tears' }, T0);
  assert.equal(c.job.kind, 'travel');
  assert.equal(c.location, 'iris-port');
  // Пилот летает на 15% быстрее: 14 с → 11,9 с.
  assert.equal(c.job.end - T0, 11_900);
  assert.equal(R.settle(c, T0 + 5000).c.location, 'iris-port');
  const s = R.settle(c, T0 + 12_000);
  assert.equal(s.c.location, 'tears');
  assert.equal(s.c.job, null);
  assert.equal(s.events[0].t, 'arrive');
  // В пути нельзя лететь ещё раз.
  assert.equal(R.act(c, { type: 'travel', to: 'plume' }, T0 + 1000, 1).ok, false);
});

test('закрытые сектора: в Корону — с 3-го уровня, маршрут через открытые точки', () => {
  const c = pilot();
  const r = R.act(c, { type: 'travel', to: 'crown-7' }, T0, 1);
  assert.equal(r.ok, false);
  assert.match(r.error, /3-го уровня/);
  const lvl3 = run(pilot({ level: 3 }), { type: 'travel', to: 'crown-7' }, T0);
  assert.deepEqual(lvl3.job.route[0], 'iris-port');
  assert.equal(lvl3.job.route.at(-1), 'crown-7');
  // Сайфер: через Корону короче, чем напрямую с Причала, но с 5-го уровня.
  assert.equal(R.act(lvl3, { type: 'travel', to: 'cipher-obs' }, T0 + 999_999, 1).ok, false);
});

test('добыча: только в поле, 20 секунд, груз в трюм, опыт', () => {
  const station = R.act(pilot(), { type: 'mine' }, T0, 1);
  assert.equal(station.ok, false);
  let c = R.settle(run(pilot(), { type: 'travel', to: 'tears' }, T0), T0 + 20_000).c;
  c = run(c, { type: 'mine' }, T0 + 20_000, 12345);
  assert.equal(c.job.end, T0 + 40_000);
  const s = R.settle(c, T0 + 40_000);
  const got = Object.values(s.c.cargo).reduce((a, b) => a + b, 0);
  assert.ok(got >= 4 && got <= 7, `добыто ${got}`);
  assert.ok(s.c.cargo.ore > 0);
  assert.ok(s.c.xp > 0);
  // Тот же seed — тот же итог (сервер не даёт «перекрутить» добычу).
  assert.deepEqual(R.settle(c, T0 + 40_000).c.cargo, s.c.cargo);
});

test('трюм не переполняется: лишнее не берётся, полный трюм не даёт начать добычу', () => {
  const full = R.settle({ ...pilot({ location: 'tears', cargo: { ore: 28 } }), job: { kind: 'mine', route: ['tears'], start: T0, end: T0 + 1, seed: 99 } }, T0 + 2).c;
  assert.equal(R.used(full), 30);
  const r = R.act(full, { type: 'mine' }, T0 + 5, 1);
  assert.equal(r.ok, false);
  assert.match(r.error, /Трюм полон/);
});

test('продажа: только на станции, не больше, чем есть, кредиты по цене дня', () => {
  const c = pilot({ cargo: { ore: 10 } });
  const price = R.priceAt('aurora', 'iris-port', 'ore', R.dayKey(T0), 'pilot');
  const after = run(c, { type: 'sell', item: 'ore', qty: 4 }, T0);
  assert.equal(after.cargo.ore, 6);
  assert.equal(after.credits, R.START_CREDITS + price * 4);
  assert.equal(R.act(c, { type: 'sell', item: 'ore', qty: 11 }, T0, 1).ok, false);
  assert.equal(R.act(c, { type: 'sell', item: 'ice', qty: 1 }, T0, 1).ok, false);
  assert.equal(R.act({ ...c, location: 'tears' }, { type: 'sell', item: 'ore', qty: 1 }, T0, 1).ok, false);
  // Цена дня в пределах ±15% от базы × множитель станции; торговец — на 10% дороже.
  for (const item of Object.keys(R.ITEMS)) {
    const p = R.priceAt('aurora', 'iris-port', item, '2026-12-17');
    const base = R.ITEMS[item].base * R.nodeById('iris-port').market[item];
    assert.ok(p >= Math.floor(base * 0.85) && p <= Math.ceil(base * 1.15), `${item}: ${p}`);
    assert.ok(R.priceAt('aurora', 'iris-port', item, '2026-12-17', 'trader') >= p);
  }
});

test('улучшения: цена, уровень пилота и максимум', () => {
  const poor = R.act(pilot({ credits: 100 }), { type: 'upgrade', module: 'hold' }, T0, 1);
  assert.equal(poor.ok, false);
  const c = run(pilot({ credits: 1000 }), { type: 'upgrade', module: 'hold' }, T0);
  assert.equal(c.hold, 2);
  assert.equal(c.credits, 400);
  assert.equal(R.capacityOf(2), 45);
  const r = R.act({ ...c, credits: 99999 }, { type: 'upgrade', module: 'hold' }, T0, 1);
  assert.equal(r.ok, false); // до 3-го уровня трюма нужен 3-й уровень пилота
  assert.equal(R.act(pilot({ hold: 5, credits: 99999, level: 20 }), { type: 'upgrade', module: 'hold' }, T0, 1).ok, false);
});

test('доска миссий: одинакова в течение дня, своя у каждого пилота, нельзя взять дважды и больше трёх', () => {
  const c = pilot();
  const day = R.dayKey(T0);
  const a = R.boardFor('aurora', c, 'iris-port', day);
  assert.equal(a.length, R.BOARD_SIZE);
  assert.deepEqual(a, R.boardFor('aurora', c, 'iris-port', day));
  const others = [8, 9, 10, 11].map((id) => JSON.stringify(R.boardFor('aurora', { ...c, id }, 'iris-port', day)));
  assert.ok(others.some((b) => b !== JSON.stringify(a)), 'у разных пилотов разные доски');
  assert.notDeepEqual(a, R.boardFor('aurora', c, 'iris-port', '2026-12-18'));
  let x = run(c, { type: 'accept', offer: a[0].offer }, T0);
  assert.equal(x.missions.length, 1);
  assert.equal(R.act(x, { type: 'accept', offer: a[0].offer }, T0, 1).ok, false);
  assert.equal(R.act(x, { type: 'accept', offer: 'nope' }, T0, 1).ok, false);
  assert.equal(R.act({ ...c, location: 'tears' }, { type: 'accept', offer: a[0].offer }, T0, 1).ok, false);
});

test('поставка: сдаётся на этой станции, забирает груз, даёт кредиты и опыт', () => {
  const c = pilot();
  const day = R.dayKey(T0);
  const m = { ...R.boardFor('aurora', c, 'iris-port', day)[0], kind: 'deliver', target: 'iris-port', item: 'ore', qty: 5, reward: 100, xp: 30, id: 1 };
  const short = R.act({ ...c, missions: [m], cargo: { ore: 4 } }, { type: 'complete', mission: 1 }, T0, 1);
  assert.equal(short.ok, false);
  const done = run({ ...c, missions: [m], cargo: { ore: 7 } }, { type: 'complete', mission: 1 }, T0);
  assert.equal(done.cargo.ore, 2);
  assert.equal(done.credits, R.START_CREDITS + 100);
  assert.equal(done.xp, 30);
  assert.equal(done.missions[0].status, 'done');
  assert.equal(R.act(done, { type: 'complete', mission: 1 }, T0, 1).ok, false);
});

test('курьер: контейнер занимает место, сдаётся только на станции назначения', () => {
  const m = { offer: 'x', kind: 'courier', station: 'iris-port', target: 'vex-dock', item: null, qty: 0, reward: 200, xp: 40, status: 'active', id: 2 };
  const c = pilot({ missions: [m] });
  assert.equal(R.used(c), R.PARCEL_SIZE);
  assert.equal(R.act(c, { type: 'complete', mission: 2 }, T0, 1).ok, false);
  const there = run({ ...c, location: 'vex-dock' }, { type: 'complete', mission: 2 }, T0);
  assert.equal(there.credits, R.START_CREDITS + 200);
  assert.equal(R.used(there), 0);
});

test('уровни: опыт переносится, следующий уровень дороже', () => {
  const m = { offer: 'x', kind: 'courier', station: 'iris-port', target: 'iris-port', item: null, qty: 0, reward: 0, xp: 250, status: 'active', id: 3 };
  const c = run(pilot({ missions: [m] }), { type: 'complete', mission: 3 }, T0);
  // 100 на 1→2, 160 на 2→3: 250 опыта = 2-й уровень и 150 сверху.
  assert.equal(c.level, 2);
  assert.equal(c.xp, 150);
  assert.equal(R.xpNeed(2), 160);
});

test('остановка добычи и неизвестные действия', () => {
  const c = run(pilot({ location: 'tears' }), { type: 'mine' }, T0);
  const stopped = run(c, { type: 'stop' }, T0 + 1000);
  assert.equal(stopped.job, null);
  assert.deepEqual(stopped.cargo, {});
  assert.equal(R.act(pilot(), { type: 'stop' }, T0, 1).ok, false);
  assert.equal(R.act(pilot(), { type: 'warp' }, T0, 1).ok, false);
});

test('исходный пилот не меняется (действия работают на копии)', () => {
  const c = pilot({ cargo: { ore: 3 } });
  const before = JSON.stringify(c);
  R.act(c, { type: 'sell', item: 'ore', qty: 3 }, T0, 1);
  R.settle({ ...c, job: { kind: 'travel', route: ['iris-port', 'tears'], start: T0, end: T0 + 1, seed: 1 } }, T0 + 5);
  assert.equal(JSON.stringify(c), before);
});

test('вид для клиента: маршруты с временем, цены и доска только на станции', () => {
  const v = R.charView(pilot(), T0);
  assert.ok(v.station);
  assert.equal(v.station.board.length, 3);
  assert.ok(v.routes.tears.ms > 0);
  assert.equal(v.routes['crown-7'], undefined); // закрыт до 3-го уровня
  const f = R.charView(pilot({ location: 'tears' }), T0);
  assert.equal(f.station, null);
  const m = R.mapView();
  assert.equal(m.nodes.length, R.NODES.length);
  assert.ok(m.nodes.every((n) => !('market' in n)));
});

test('внешность пилота: форма и размер проверяются, остальное приводит игра', () => {
  const look = { v: 2, model: 'human', human: { face: { mix: [0.333, 0.333, 0.334], detail: { 'nose-scale-horiz:decr|incr': 0.2 } } }, skin: '#ffffff' };
  assert.deepEqual(R.cleanLook(look), look);
  assert.equal(R.cleanLook(null), null);
  assert.equal(R.isLookInput(null), true);
  assert.equal(R.cleanLook({ x: 1 / 3 }).x, 0.333);
  assert.equal(R.cleanLook({ x: 1e9 }).x, 1000);
  for (const bad of ['twist', [1, 2], 5, { s: '<b>' }, { s: 'Привет' }, { 'a b': 1 }, { a: { b: { c: { d: { e: { f: 1 } } } } } }, { a: Array(9).fill(0) }, { a: 'x'.repeat(41) }])
    assert.equal(R.isLookInput(bad), false, JSON.stringify(bad));
  assert.equal(R.isLookInput(Object.fromEntries(Array.from({ length: 61 }, (_, i) => ['k' + i, 1]))), false);
  assert.equal(R.isLookInput(Object.fromEntries(Array.from({ length: 50 }, (_, i) => ['k' + i, Array(8).fill('x'.repeat(40))]))), false);
});
