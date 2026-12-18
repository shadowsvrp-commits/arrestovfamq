/**
 * Phantoms Elite Master · Галактика — правила мира. Чистые функции без базы и сети: сервер вызывает их внутри
 * транзакции, тесты — напрямую. Клиент игры ничего не считает сам: он присылает намерение («лететь туда»),
 * сервер проверяет его здесь и сохраняет результат.
 *
 * Время — миллисекунды Unix. Случайность — детерминированная, от зерна, чтобы итог нельзя было «перекрутить».
 */

// ───────── Предметы ─────────

export type ItemId = 'ore' | 'ice' | 'gas' | 'quartz' | 'voidcore';
export const ITEMS: Record<ItemId, { name: string; base: number; about: string }> = {
  ore: { name: 'Железная руда', base: 12, about: 'Самый ходовой груз: из неё на станциях печатают корпуса.' },
  ice: { name: 'Водяной лёд', base: 14, about: 'Вода, кислород и топливо для систем жизнеобеспечения.' },
  gas: { name: 'Тяжёлый газ', base: 18, about: 'Сырьё для двигателей и реакторов станций.' },
  quartz: { name: 'Кварцит', base: 40, about: 'Кристаллы для навигационных и сенсорных блоков.' },
  voidcore: { name: 'Ядро пустоты', base: 120, about: 'Редкая находка в тёмных рифах. Обсерватория платит за них лучше всех.' },
};
export const isItem = (x: unknown): x is ItemId => typeof x === 'string' && Object.hasOwn(ITEMS, x);
/** Опечатанный контейнер курьерской миссии занимает место в трюме. */
export const PARCEL_SIZE = 5;

// ───────── Карта ─────────

export type Sector = { id: string; name: string; minLevel: number; x: number; y: number; r: number; hue: number };
export type Yield = { item: ItemId; w: number };
export type MapNode = {
  id: string;
  name: string;
  kind: 'station' | 'field';
  sector: string;
  x: number;
  y: number;
  about: string;
  /** Поле: что и с каким весом добывается, насколько богато. */
  yields?: Yield[];
  richness?: number;
  /** Станция: множители цен скупки. */
  market?: Partial<Record<ItemId, number>>;
};

export const SECTORS: Sector[] = [
  { id: 'iris', name: 'Предел Ирис', minLevel: 1, x: 190, y: 330, r: 175, hue: 195 },
  { id: 'vex', name: 'Туманность Векс', minLevel: 1, x: 450, y: 125, r: 140, hue: 280 },
  { id: 'crown', name: 'Расколотая Корона', minLevel: 3, x: 590, y: 450, r: 150, hue: 25 },
  { id: 'cipher', name: 'Глубина Сайфер', minLevel: 5, x: 860, y: 300, r: 150, hue: 160 },
];

export const NODES: MapNode[] = [
  {
    id: 'iris-port', name: 'Ирис-Порт', kind: 'station', sector: 'iris', x: 190, y: 330,
    about: 'Тихая пограничная станция. Здесь начинают все новые пилоты.',
    market: { ore: 1, ice: 1.05, gas: 1.1, quartz: 1, voidcore: 0.9 },
  },
  {
    id: 'tears', name: 'Пояс Каменных Слёз', kind: 'field', sector: 'iris', x: 95, y: 215,
    about: 'Плотный пояс железистых астероидов. Безопасно и надёжно.',
    yields: [{ item: 'ore', w: 9 }, { item: 'quartz', w: 1 }], richness: 1,
  },
  {
    id: 'plume', name: 'Ледяной шлейф', kind: 'field', sector: 'iris', x: 255, y: 470,
    about: 'Хвост замёрзшей кометы: лёд и немного руды.',
    yields: [{ item: 'ice', w: 8 }, { item: 'ore', w: 2 }], richness: 1,
  },
  {
    id: 'vex-dock', name: 'Причал Векс', kind: 'station', sector: 'vex', x: 470, y: 150,
    about: 'Станция газодобытчиков в фиолетовой туманности. Нужен лёд — платят щедро.',
    market: { ore: 1.15, ice: 1.3, gas: 0.8, quartz: 1.05, voidcore: 1 },
  },
  {
    id: 'pocket', name: 'Газовый карман', kind: 'field', sector: 'vex', x: 355, y: 70,
    about: 'Плотное облако тяжёлого газа и ледяной пыли.',
    yields: [{ item: 'gas', w: 8 }, { item: 'ice', w: 2 }], richness: 1,
  },
  {
    id: 'crown-7', name: 'Корона-7', kind: 'station', sector: 'crown', x: 610, y: 410,
    about: 'Верфь на обломках старой станции. Здесь строят корабли — руда и кварцит в цене.',
    market: { ore: 1.3, ice: 1, gas: 1.2, quartz: 1.2, voidcore: 1.05 },
  },
  {
    id: 'shards', name: 'Обломки Короны', kind: 'field', sector: 'crown', x: 500, y: 530,
    about: 'Осколки разрушенной луны: руда вперемешку с кварцитом.',
    yields: [{ item: 'ore', w: 5 }, { item: 'quartz', w: 5 }], richness: 1.2,
  },
  {
    id: 'cipher-obs', name: 'Обсерватория Сайфер', kind: 'station', sector: 'cipher', x: 845, y: 245,
    about: 'Научная станция на краю карты. Скупает ядра пустоты и кварцит.',
    market: { ore: 1.1, ice: 1.2, gas: 1.15, quartz: 1.35, voidcore: 1.4 },
  },
  {
    id: 'reef', name: 'Тёмный риф', kind: 'field', sector: 'cipher', x: 905, y: 420,
    about: 'Чёрные кристаллические глыбы. Здесь находят ядра пустоты.',
    yields: [{ item: 'quartz', w: 6 }, { item: 'voidcore', w: 2 }], richness: 1.3,
  },
];

/** Трассы: [откуда, куда, секунд полёта на базовом двигателе]. */
export const LANES: [string, string, number][] = [
  ['iris-port', 'tears', 14],
  ['iris-port', 'plume', 14],
  ['iris-port', 'vex-dock', 36],
  ['vex-dock', 'pocket', 14],
  ['vex-dock', 'crown-7', 32],
  ['plume', 'shards', 30],
  ['crown-7', 'shards', 14],
  ['crown-7', 'cipher-obs', 34],
  ['vex-dock', 'cipher-obs', 44],
  ['cipher-obs', 'reef', 16],
];

export const START_NODE = 'iris-port';
const NODE = new Map(NODES.map((n) => [n.id, n]));
const SECTOR = new Map(SECTORS.map((s) => [s.id, s]));
export const nodeById = (id: string) => NODE.get(id);
export const sectorOf = (node: string) => SECTOR.get(NODE.get(node)?.sector ?? '');

// ───────── Пилот ─────────

export const ORIGINS = {
  pilot: { name: 'Пилот', about: 'Летает быстрее: полёты короче на 15%.' },
  miner: { name: 'Добытчик', about: 'Бурит лучше: добыча больше на 25%.' },
  trader: { name: 'Торговец', about: 'Умеет торговаться: продаёт на 10% дороже.' },
} as const;
export type Origin = keyof typeof ORIGINS;
export const isOrigin = (x: unknown): x is Origin => typeof x === 'string' && Object.hasOwn(ORIGINS, x);

/**
 * Внешность онлайн-персонажа (3D-редактор игры). Только вид — на правила мира не влияет.
 * Сервер проверяет форму и размер (вложенность, ключи, строки, числа); к допустимым значениям
 * её приводит сама игра при показе (у других игроков тоже). null — внешность по умолчанию.
 */
export type Look = Record<string, unknown>;
export const LOOK_MAX = 6000;
const LOOK_KEY = /^[A-Za-z0-9:|_-]{1,40}$/;
const LOOK_STR = /^[#A-Za-z0-9 :|_.+-]{0,40}$/;
export function cleanLook(raw: unknown): Look | null {
  if (raw === null || raw === undefined) return null;
  const walk = (v: unknown, depth: number): unknown => {
    if (typeof v === 'number') return Number.isFinite(v) ? Math.max(-1000, Math.min(1000, Math.round(v * 1000) / 1000)) : 0;
    if (typeof v === 'boolean') return v;
    if (typeof v === 'string') {
      if (!LOOK_STR.test(v)) throw new Error('str');
      return v;
    }
    if (depth >= 5) throw new Error('deep');
    if (Array.isArray(v)) {
      if (v.length > 8) throw new Error('arr');
      return v.map((x) => walk(x, depth + 1));
    }
    if (v && typeof v === 'object') {
      const keys = Object.keys(v);
      if (keys.length > 60) throw new Error('keys');
      const out: Look = {};
      for (const k of keys) {
        if (!LOOK_KEY.test(k)) throw new Error('key');
        out[k] = walk((v as Look)[k], depth + 1);
      }
      return out;
    }
    throw new Error('type');
  };
  let out: unknown;
  try {
    out = walk(raw, 0);
  } catch {
    return null;
  }
  if (!out || typeof out !== 'object' || Array.isArray(out) || JSON.stringify(out).length > LOOK_MAX) return null;
  return out as Look;
}
/** Пришло ли что-то похожее на внешность (иначе — ошибка запроса, а не тихий сброс). */
export const isLookInput = (raw: unknown) => raw === null || cleanLook(raw) !== null;
export const cleanHue = (h: unknown) => {
  const n = Math.round(Number(h));
  return Number.isFinite(n) ? ((n % 360) + 360) % 360 : 200;
};

export type Module = 'hold' | 'drill' | 'engine';
export const MODULES: Record<Module, { name: string; about: string }> = {
  hold: { name: 'Трюм', about: 'Сколько груза помещается в корабль.' },
  drill: { name: 'Бур', about: 'Сколько ресурсов приносит один цикл добычи.' },
  engine: { name: 'Двигатель', about: 'Насколько быстро корабль летит по трассам.' },
};
export const isModule = (x: unknown): x is Module => x === 'hold' || x === 'drill' || x === 'engine';
export const MAX_MODULE = 5;
/** Цена улучшения до уровня 2…5 и нужный уровень пилота. */
export const UPGRADE_COST = [0, 0, 600, 1500, 3500, 8000];
export const UPGRADE_LEVEL = [0, 0, 1, 3, 5, 7];

export const START_CREDITS = 500;
export const MAX_LEVEL = 50;
export const MINE_MS = 20_000;
export const MAX_ACTIVE_MISSIONS = 3;
export const BOARD_SIZE = 3;

export const NAME_RE = /^[A-Za-zА-Яа-яЁё0-9 _-]{3,16}$/;
export const cleanName = (raw: string) => raw.replace(/\s+/g, ' ').trim().slice(0, 16);
/** Опыт до следующего уровня. */
export const xpNeed = (level: number) => 100 + 60 * (level - 1);
export const capacityOf = (hold: number) => 30 + 15 * (hold - 1);
export const mineYieldBase = (drill: number) => 5 + 2 * (drill - 1);
const engineFactor = (engine: number, origin: Origin) => (1 - 0.1 * (engine - 1)) * (origin === 'pilot' ? 0.85 : 1);

export type Mission = {
  id?: number;
  offer: string;
  kind: 'deliver' | 'courier';
  /** Где взята. */
  station: string;
  /** Где сдать: для поставки — та же станция, для курьера — другая. */
  target: string;
  item: ItemId | null;
  qty: number;
  reward: number;
  xp: number;
  status: 'active' | 'done' | 'abandoned';
};

export type Job = { kind: 'travel' | 'mine'; route: string[]; start: number; end: number; seed: number };

export type Char = {
  id: number;
  world: string;
  name: string;
  origin: Origin;
  hue: number;
  look: Look | null;
  level: number;
  xp: number;
  credits: number;
  location: string;
  hold: number;
  drill: number;
  engine: number;
  job: Job | null;
  cargo: Partial<Record<ItemId, number>>;
  missions: Mission[];
  stats: Record<string, number>;
};

/** События для ленты в игре: «прибыли на…», «добыто…», «миссия выполнена». */
export type GxEvent = { t: string; text: string };

// ───────── Случайность ─────────

export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const dayKey = (now: number) => new Date(now).toISOString().slice(0, 10);

// ───────── Груз ─────────

export function used(c: Pick<Char, 'cargo' | 'missions'>): number {
  let n = 0;
  for (const q of Object.values(c.cargo)) n += q ?? 0;
  for (const m of c.missions) if (m.status === 'active' && m.kind === 'courier') n += PARCEL_SIZE;
  return n;
}
const free = (c: Char) => Math.max(0, capacityOf(c.hold) - used(c));

function addXp(c: Char, xp: number, ev: GxEvent[]) {
  c.xp += Math.max(0, Math.round(xp));
  while (c.level < MAX_LEVEL && c.xp >= xpNeed(c.level)) {
    c.xp -= xpNeed(c.level);
    c.level++;
    ev.push({ t: 'level', text: `Новый уровень пилота: ${c.level}` });
  }
  if (c.level >= MAX_LEVEL) c.xp = Math.min(c.xp, xpNeed(c.level) - 1);
}
const bump = (c: Char, key: string, n = 1) => {
  c.stats[key] = (c.stats[key] ?? 0) + n;
};

// ───────── Маршруты ─────────

const ADJ = new Map<string, { to: string; secs: number }[]>();
for (const [a, b, secs] of LANES) {
  ADJ.set(a, [...(ADJ.get(a) ?? []), { to: b, secs }]);
  ADJ.set(b, [...(ADJ.get(b) ?? []), { to: a, secs }]);
}
/** Открыт ли пилоту сектор точки. */
export const nodeOpen = (node: string, level: number) => (sectorOf(node)?.minLevel ?? 99) <= level;

/** Кратчайшие маршруты от точки по открытым секторам (Дейкстра; точек мало). */
export function routesFrom(from: string, level: number): Map<string, { secs: number; path: string[] }> {
  const best = new Map<string, { secs: number; path: string[] }>([[from, { secs: 0, path: [from] }]]);
  const todo = [from];
  while (todo.length) {
    todo.sort((x, y) => best.get(x)!.secs - best.get(y)!.secs);
    const cur = todo.shift()!;
    const here = best.get(cur)!;
    for (const { to, secs } of ADJ.get(cur) ?? []) {
      if (!nodeOpen(to, level)) continue;
      const s = here.secs + secs;
      const old = best.get(to);
      if (!old || s < old.secs) {
        best.set(to, { secs: s, path: [...here.path, to] });
        if (!todo.includes(to)) todo.push(to);
      }
    }
  }
  return best;
}
export const travelMs = (baseSecs: number, c: Pick<Char, 'engine' | 'origin'>) => Math.round(baseSecs * 1000 * engineFactor(c.engine, c.origin));

// ───────── Цены и доска миссий ─────────

/** Цена скупки на станции сегодня: базовая × множитель станции × колебание дня (±15%) × торговец. */
export function priceAt(world: string, station: string, item: ItemId, day: string, origin?: Origin): number {
  const n = nodeById(station);
  if (!n?.market) return 0;
  const drift = 0.85 + rng(hash(`${world}|${station}|${item}|${day}`))() * 0.3;
  return Math.max(1, Math.round(ITEMS[item].base * (n.market[item] ?? 1) * drift * (origin === 'trader' ? 1.1 : 1)));
}

/** Предложения на доске станции: свои у каждого пилота, меняются раз в сутки. */
export function boardFor(world: string, c: Pick<Char, 'id' | 'level'>, station: string, day: string): Mission[] {
  const n = nodeById(station);
  if (n?.kind !== 'station') return [];
  const out: Mission[] = [];
  const others = NODES.filter((x) => x.kind === 'station' && x.id !== station && nodeOpen(x.id, c.level));
  const routes = routesFrom(station, c.level);
  for (let i = 0; i < BOARD_SIZE; i++) {
    const r = rng(hash(`${world}|${c.id}|${station}|${day}|${i}`));
    const offer = `${day}:${station}:${i}`;
    const courier = others.length > 0 && r() < 0.4;
    if (courier) {
      const target = others[Math.floor(r() * others.length)]!;
      const secs = routes.get(target.id)?.secs ?? 60;
      out.push({ offer, kind: 'courier', station, target: target.id, item: null, qty: 0, reward: Math.round(80 + secs * 5 + r() * 40), xp: Math.round(20 + secs * 0.6), status: 'active' });
    } else {
      const pool: ItemId[] = c.level >= 5 ? ['ore', 'ice', 'gas', 'quartz', 'voidcore'] : c.level >= 3 ? ['ore', 'ice', 'gas', 'quartz'] : ['ore', 'ice', 'gas'];
      const item = pool[Math.floor(r() * pool.length)]!;
      const scale = item === 'voidcore' ? 0.15 : item === 'quartz' ? 0.4 : 1;
      const qty = Math.max(2, Math.round((8 + r() * 14 + c.level * 2) * scale));
      out.push({ offer, kind: 'deliver', station, target: station, item, qty, reward: Math.round(qty * ITEMS[item].base * 1.7), xp: Math.round(15 + qty * (item === 'voidcore' ? 6 : item === 'quartz' ? 2.5 : 1)), status: 'active' });
    }
  }
  return out;
}

// ───────── Ход времени ─────────

/** Довести пилота до «сейчас»: завершить полёт или цикл добычи, если их время вышло. */
export function settle(c0: Char, now: number): { c: Char; events: GxEvent[] } {
  const c = clone(c0);
  const ev: GxEvent[] = [];
  const j = c.job;
  if (j && now >= j.end) {
    if (j.kind === 'travel') {
      c.location = j.route[j.route.length - 1]!;
      bump(c, 'trips');
      ev.push({ t: 'arrive', text: `Прибытие: ${nodeById(c.location)?.name ?? c.location}` });
    } else {
      const got = mineRoll(c, j.seed);
      let room = free(c);
      let added = 0;
      const parts: string[] = [];
      for (const [item, q] of got) {
        const take = Math.min(q, room);
        if (take <= 0) continue;
        c.cargo[item] = (c.cargo[item] ?? 0) + take;
        room -= take;
        added += take;
        parts.push(`${ITEMS[item].name} ×${take}`);
      }
      bump(c, 'mined', added);
      ev.push({ t: 'mined', text: `Добыто: ${parts.length ? parts.join(', ') : 'ничего — трюм полон'}` });
      if (added > 0 && room === 0) ev.push({ t: 'full', text: 'Трюм заполнен' });
      if (added > 0) addXp(c, Math.max(1, Math.floor(added / 2)), ev);
    }
    c.job = null;
  }
  return { c, events: ev };
}

/** Сколько и чего приносит цикл добычи (по зерну, выданному сервером при старте цикла). */
export function mineRoll(c: Pick<Char, 'location' | 'drill' | 'origin'>, seed: number): [ItemId, number][] {
  const n = nodeById(c.location);
  if (n?.kind !== 'field' || !n.yields) return [];
  const r = rng(seed);
  const total = Math.max(1, Math.round(mineYieldBase(c.drill) * (n.richness ?? 1) * (c.origin === 'miner' ? 1.25 : 1) * (0.85 + r() * 0.3)));
  const sumW = n.yields.reduce((s, y) => s + y.w, 0);
  const out = new Map<ItemId, number>();
  for (let i = 0; i < total; i++) {
    let x = r() * sumW;
    const y = n.yields.find((y) => (x -= y.w) < 0) ?? n.yields[0]!;
    out.set(y.item, (out.get(y.item) ?? 0) + 1);
  }
  return [...out];
}

// ───────── Действия игрока ─────────

export type Action =
  | { type: 'travel'; to: string }
  | { type: 'mine' }
  | { type: 'stop' }
  | { type: 'sell'; item: ItemId; qty: number }
  | { type: 'upgrade'; module: Module }
  | { type: 'accept'; offer: string }
  | { type: 'complete'; mission: number }
  | { type: 'abandon'; mission: number };

export type ActResult = { ok: true; c: Char; events: GxEvent[] } | { ok: false; error: string };

/** Выполнить действие. Пилот уже приведён к «сейчас» через settle. seed — случайное число сервера. */
export function act(c0: Char, a: Action, now: number, seed: number): ActResult {
  const c = clone(c0);
  const ev: GxEvent[] = [];
  const fail = (error: string): ActResult => ({ ok: false, error });
  const here = nodeById(c.location);
  if (!here) return fail('Пилот потерялся — обратитесь в поддержку SHADER');
  const busy = c.job && now < c.job.end;
  const day = dayKey(now);

  switch (a.type) {
    case 'travel': {
      if (busy) return fail(c.job!.kind === 'travel' ? 'Корабль уже в пути' : 'Сначала остановите добычу');
      const to = nodeById(a.to);
      if (!to) return fail('Нет такой точки на карте');
      if (to.id === c.location) return fail('Вы уже здесь');
      if (!nodeOpen(to.id, c.level)) return fail(`Сектор «${sectorOf(to.id)?.name}» открывается с ${sectorOf(to.id)?.minLevel}-го уровня пилота`);
      const route = routesFrom(c.location, c.level).get(to.id);
      if (!route) return fail('Туда нет открытой трассы');
      c.job = { kind: 'travel', route: route.path, start: now, end: now + travelMs(route.secs, c), seed };
      ev.push({ t: 'depart', text: `Курс: ${to.name}` });
      break;
    }
    case 'mine': {
      if (busy) return fail(c.job!.kind === 'travel' ? 'Корабль в пути' : 'Добыча уже идёт');
      if (here.kind !== 'field') return fail('Добывать можно только в поле астероидов или облаке');
      if (free(c) <= 0) return fail('Трюм полон — продайте груз на станции');
      c.job = { kind: 'mine', route: [c.location], start: now, end: now + MINE_MS, seed };
      break;
    }
    case 'stop': {
      if (!busy || c.job!.kind !== 'mine') return fail('Добыча не идёт');
      c.job = null;
      ev.push({ t: 'stop', text: 'Добыча остановлена' });
      break;
    }
    case 'sell': {
      if (busy && c.job!.kind === 'travel') return fail('Корабль в пути');
      if (here.kind !== 'station' || !here.market) return fail('Продать груз можно только на станции');
      if (!isItem(a.item)) return fail('Нет такого груза');
      const have = c.cargo[a.item] ?? 0;
      const qty = Math.floor(a.qty);
      if (!Number.isFinite(qty) || qty < 1) return fail('Укажите количество');
      if (qty > have) return fail('Столько груза нет в трюме');
      const price = priceAt(c.world, here.id, a.item, day, c.origin);
      c.cargo[a.item] = have - qty;
      if (!c.cargo[a.item]) delete c.cargo[a.item];
      c.credits += price * qty;
      bump(c, 'earned', price * qty);
      ev.push({ t: 'sell', text: `Продано: ${ITEMS[a.item].name} ×${qty} за ${price * qty} кр.` });
      break;
    }
    case 'upgrade': {
      if (busy && c.job!.kind === 'travel') return fail('Корабль в пути');
      if (here.kind !== 'station') return fail('Улучшать корабль можно на станции');
      if (!isModule(a.module)) return fail('Нет такого модуля');
      const lvl = c[a.module];
      if (lvl >= MAX_MODULE) return fail('Модуль уже на максимуме');
      const next = lvl + 1;
      if (c.level < UPGRADE_LEVEL[next]!) return fail(`Нужен ${UPGRADE_LEVEL[next]}-й уровень пилота`);
      const cost = UPGRADE_COST[next]!;
      if (c.credits < cost) return fail(`Не хватает кредитов: нужно ${cost}`);
      c.credits -= cost;
      c[a.module] = next;
      ev.push({ t: 'upgrade', text: `${MODULES[a.module].name}: уровень ${next}` });
      break;
    }
    case 'accept': {
      if (busy && c.job!.kind === 'travel') return fail('Корабль в пути');
      if (here.kind !== 'station') return fail('Миссии берут на станции');
      const offer = boardFor(c.world, c, here.id, day).find((m) => m.offer === a.offer);
      if (!offer) return fail('Это предложение уже снято с доски');
      if (c.missions.some((m) => m.offer === offer.offer)) return fail('Эта миссия уже взята');
      if (c.missions.filter((m) => m.status === 'active').length >= MAX_ACTIVE_MISSIONS) return fail(`Одновременно — не больше ${MAX_ACTIVE_MISSIONS} миссий`);
      if (offer.kind === 'courier' && free(c) < PARCEL_SIZE) return fail(`Для контейнера нужно ${PARCEL_SIZE} мест в трюме`);
      c.missions.push(offer);
      ev.push({ t: 'accept', text: offer.kind === 'courier' ? `Контейнер принят: доставить на ${nodeById(offer.target)?.name}` : `Заказ принят: ${ITEMS[offer.item!].name} ×${offer.qty}` });
      break;
    }
    case 'complete': {
      if (busy && c.job!.kind === 'travel') return fail('Корабль в пути');
      const m = c.missions.find((x) => x.id === a.mission && x.status === 'active');
      if (!m) return fail('Миссия не найдена');
      if (c.location !== m.target) return fail(`Сдать можно на станции ${nodeById(m.target)?.name}`);
      if (m.kind === 'deliver') {
        const have = c.cargo[m.item!] ?? 0;
        if (have < m.qty) return fail(`Нужно ${m.qty} × ${ITEMS[m.item!].name}, в трюме ${have}`);
        c.cargo[m.item!] = have - m.qty;
        if (!c.cargo[m.item!]) delete c.cargo[m.item!];
      }
      m.status = 'done';
      c.credits += m.reward;
      bump(c, 'missions');
      bump(c, 'earned', m.reward);
      ev.push({ t: 'done', text: `Миссия выполнена: +${m.reward} кр., +${m.xp} опыта` });
      addXp(c, m.xp, ev);
      break;
    }
    case 'abandon': {
      const m = c.missions.find((x) => x.id === a.mission && x.status === 'active');
      if (!m) return fail('Миссия не найдена');
      m.status = 'abandoned';
      ev.push({ t: 'abandon', text: 'Миссия отменена' });
      break;
    }
    default:
      return fail('Неизвестное действие');
  }
  return { ok: true, c, events: ev };
}

/** Новый пилот. Имя и происхождение уже проверены вызывающим. */
export function newChar(world: string, name: string, origin: Origin, hue: number, look: Look | null = null): Omit<Char, 'id'> {
  return {
    world, name, origin, hue: Math.max(0, Math.min(359, Math.round(hue))) || 0, look,
    level: 1, xp: 0, credits: START_CREDITS, location: START_NODE,
    hold: 1, drill: 1, engine: 1, job: null, cargo: {}, missions: [], stats: {},
  };
}

function clone(c: Char): Char {
  return {
    ...c,
    job: c.job ? { ...c.job, route: [...c.job.route] } : null,
    cargo: { ...c.cargo },
    missions: c.missions.map((m) => ({ ...m })),
    stats: { ...c.stats },
  };
}

// ───────── Что видит игра ─────────

/** Карта для клиента: одинакова для всех миров. */
export function mapView() {
  return {
    sectors: SECTORS,
    nodes: NODES.map(({ market, ...n }) => ({ ...n, services: n.kind === 'station' ? ['market', 'missions', 'shipyard'] : ['mining'] })),
    lanes: LANES.map(([a, b, secs]) => ({ a, b, secs })),
    items: Object.entries(ITEMS).map(([id, i]) => ({ id, ...i })),
    origins: Object.entries(ORIGINS).map(([id, o]) => ({ id, ...o })),
    modules: Object.entries(MODULES).map(([id, m]) => ({ id, ...m })),
    rules: { mineMs: MINE_MS, parcelSize: PARCEL_SIZE, maxMissions: MAX_ACTIVE_MISSIONS, maxModule: MAX_MODULE },
  };
}

/** Состояние пилота для клиента: всё уже посчитано сервером. */
export function charView(c: Char, now: number) {
  const day = dayKey(now);
  const here = nodeById(c.location)!;
  const taken = new Set(c.missions.map((m) => m.offer));
  const routes = c.job?.kind === 'travel' ? new Map() : routesFrom(c.location, c.level);
  return {
    id: c.id,
    name: c.name,
    origin: c.origin,
    hue: c.hue,
    look: c.look,
    level: c.level,
    xp: c.xp,
    xpNeed: xpNeed(c.level),
    credits: c.credits,
    location: c.location,
    modules: { hold: c.hold, drill: c.drill, engine: c.engine },
    capacity: capacityOf(c.hold),
    used: used(c),
    cargo: Object.entries(c.cargo).map(([item, qty]) => ({ item, qty })),
    job: c.job && now < c.job.end ? { ...c.job, left: c.job.end - now } : null,
    missions: c.missions.filter((m) => m.status === 'active'),
    stats: c.stats,
    station:
      here.kind === 'station'
        ? {
            prices: Object.fromEntries((Object.keys(ITEMS) as ItemId[]).map((i) => [i, priceAt(c.world, here.id, i, day, c.origin)])),
            board: boardFor(c.world, c, here.id, day).filter((m) => !taken.has(m.offer)),
            upgrades: (['hold', 'drill', 'engine'] as Module[]).map((m) => {
              const next = c[m] + 1;
              return next > MAX_MODULE ? { module: m, max: true } : { module: m, next, cost: UPGRADE_COST[next], needLevel: UPGRADE_LEVEL[next] };
            }),
          }
        : null,
    routes: Object.fromEntries([...routes].filter(([id]) => id !== c.location).map(([id, r]) => [id, { ms: travelMs(r.secs, c), path: r.path }])),
    openSectors: SECTORS.filter((s) => s.minLevel <= c.level).map((s) => s.id),
    now,
  };
}
