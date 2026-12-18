import 'server-only';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import type postgres from 'postgres';
import { db } from '../db';
import {
  act,
  charView,
  cleanHue,
  cleanName,
  dayKey,
  isItem,
  cleanLook,
  isLookInput,
  isOrigin,
  NAME_RE,
  newChar,
  nodeById,
  settle,
  type Action,
  type Char,
  type GxEvent,
  type ItemId,
  type Mission,
  type Origin,
} from './rules';

type Tx = postgres.TransactionSql<Record<string, unknown>>;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export const GAME = 'phantom-cards';
const LINK_MINUTES = 10;
const TOKEN_DAYS = 90;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
/** Без похожих друг на друга знаков: нет 0/O и 1/I. */
const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const WORLD_RE = /^[a-z0-9-]{2,24}$/;
const ACTIONS_PER_MIN = 60;

export class GxError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly code = 'bad',
  ) {
    super(message);
  }
}

/** «Phantoms Elite Master · Windows» — что игра прислала о себе, без лишних знаков. */
export function cleanDevice(raw: unknown): string {
  const s = String(raw ?? '')
    .replace(/[^\p{L}\p{N} ·.,()_-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  return s || 'Phantoms Elite Master';
}

/** Код из поля ввода: регистр и дефисы не важны. */
export function normCode(raw: unknown): string | null {
  const s = String(raw ?? '')
    .toUpperCase()
    .replace(/[\s-]/g, '');
  return s.length === 8 && [...s].every((ch) => CODE_ABC.includes(ch)) ? s : null;
}
export const fmtCode = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;

// ───────── Вход из игры по коду ─────────

export async function startLink(device: string, ipHash: string) {
  const secret = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + LINK_MINUTES * 60_000);
  await db()`delete from game_links where expires_at < now() - interval '1 day'`;
  for (let i = 0; i < 5; i++) {
    const code = Array.from({ length: 8 }, () => CODE_ABC[randomInt(CODE_ABC.length)]).join('');
    try {
      await db()`
        insert into game_links (user_code, secret_hash, device, ip_hash, expires_at)
        values (${code}, ${sha256(secret)}, ${device}, ${ipHash}, ${expires})`;
      return { code: fmtCode(code), secret, expiresIn: LINK_MINUTES * 60, interval: 3 };
    } catch (e) {
      if ((e as { code?: string }).code !== '23505') throw e; // такой код уже ждёт — берём другой
    }
  }
  throw new GxError('Не удалось выдать код, попробуйте ещё раз', 503, 'busy');
}

export type PollResult = { status: 'pending' | 'slow_down' | 'denied' | 'expired' } | { status: 'ok'; token: string; nick: string };

export async function pollLink(secret: string): Promise<PollResult> {
  if (!TOKEN_RE.test(secret)) return { status: 'expired' };
  return db().begin(async (tx) => {
    const [l] = await tx<{ id: number; status: string; user_id: number | null; device: string; expired: boolean; fast: boolean }[]>`
      select id, status, user_id, device, expires_at < now() as expired,
             coalesce(polled_at > now() - interval '2 seconds', false) as fast
      from game_links where secret_hash = ${sha256(secret)} for update`;
    if (!l || l.status === 'used') return { status: 'expired' } as const;
    if (l.status === 'denied') return { status: 'denied' } as const;
    if (l.expired) return { status: 'expired' } as const;
    if (l.status === 'pending') {
      const fast = l.fast;
      await tx`update game_links set polled_at = now() where id = ${l.id}`;
      return { status: fast ? 'slow_down' : 'pending' } as const;
    }
    // Подтверждён: выдаём ключ игры один раз.
    const [u] = await tx<{ nick: string; banned: boolean }[]>`select nick, banned_at is not null as banned from users where id = ${l.user_id}`;
    await tx`update game_links set status = 'used' where id = ${l.id}`;
    if (!u || u.banned) return { status: 'denied' } as const;
    const token = randomBytes(32).toString('base64url');
    await tx`
      insert into game_tokens (token_hash, user_id, game, device, expires_at)
      values (${sha256(token)}, ${l.user_id}, ${GAME}, ${l.device}, now() + make_interval(days => ${TOKEN_DAYS}))`;
    return { status: 'ok', token, nick: u.nick } as const;
  });
}

/**
 * Вход из лаунчера: игрок уже вошёл в SHADER, поэтому код не нужен. Сайт сразу создаёт подтверждённый вход
 * и отдаёт лаунчеру одноразовый секрет на 3 минуты; лаунчер передаёт его игре при запуске,
 * игра меняет его на свой ключ (тот же /api/galaxy/link/poll).
 */
export async function launcherLink(userId: number, device: string): Promise<{ secret: string; expiresIn: number }> {
  const secret = randomBytes(32).toString('base64url');
  await db()`delete from game_links where expires_at < now() - interval '1 day'`;
  for (let i = 0; i < 5; i++) {
    const code = Array.from({ length: 8 }, () => CODE_ABC[randomInt(CODE_ABC.length)]).join('');
    try {
      await db()`
        insert into game_links (user_code, secret_hash, device, user_id, status, via, expires_at)
        values (${code}, ${sha256(secret)}, ${device}, ${userId}, 'approved', 'launcher', now() + interval '3 minutes')`;
      return { secret, expiresIn: 180 };
    } catch (e) {
      if ((e as { code?: string }).code !== '23505') throw e;
    }
  }
  throw new GxError('Не удалось подготовить вход, попробуйте ещё раз', 503, 'busy');
}

export type PendingLink = { device: string; minutesLeft: number };

/** Что за код: для экрана подтверждения в SHADER. */
export async function peekLink(code: string): Promise<PendingLink | null> {
  const [l] = await db()<{ device: string; left: number }[]>`
    select device, ceil(extract(epoch from (expires_at - now())) / 60)::int as left
    from game_links where user_code = ${code} and status = 'pending' and expires_at > now()`;
  return l ? { device: l.device, minutesLeft: Math.max(1, l.left) } : null;
}

/** Подтвердить или отклонить код. true — код был и ждал ответа. */
export async function answerLink(userId: number, code: string, allow: boolean): Promise<boolean> {
  const rows = allow
    ? await db()`update game_links set status = 'approved', user_id = ${userId}
                 where user_code = ${code} and status = 'pending' and expires_at > now() returning 1`
    : await db()`update game_links set status = 'denied', user_id = ${userId}
                 where user_code = ${code} and status = 'pending' and expires_at > now() returning 1`;
  return rows.length > 0;
}

// ───────── Ключи игры ─────────

export type GameUser = { userId: number; nick: string; tokenId: number; staffLevel: number };

/** Кто пришёл: по ключу из заголовка Authorization. Срок ключа продлевается сам. */
export async function gameUser(req: Request): Promise<GameUser> {
  const m = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.get('authorization') ?? '');
  if (!m) throw new GxError('Войдите в Галактику через SHADER', 401, 'auth');
  const [r] = await db()<{ id: number; user_id: number; nick: string; staff_level: number; banned: boolean; stale: boolean }[]>`
    select t.id, t.user_id, u.nick, u.staff_level, u.banned_at is not null as banned, t.last_used_at < now() - interval '1 hour' as stale
    from game_tokens t join users u on u.id = t.user_id
    where t.token_hash = ${sha256(m[1]!)} and t.expires_at > now()`;
  if (!r) throw new GxError('Вход устарел или был отозван в SHADER — войдите заново', 401, 'auth');
  if (r.banned) throw new GxError('Аккаунт SHADER заблокирован', 403, 'banned');
  if (r.stale) {
    await db()`update game_tokens set last_used_at = now(), expires_at = now() + make_interval(days => ${TOKEN_DAYS}) where id = ${r.id}`;
  }
  return { userId: r.user_id, nick: r.nick, tokenId: r.id, staffLevel: r.staff_level };
}

export async function revokeToken(tokenId: number, userId: number): Promise<boolean> {
  const rows = await db()`delete from game_tokens where id = ${tokenId} and user_id = ${userId} returning 1`;
  return rows.length > 0;
}

export type GameDevice = { id: number; device: string; createdAt: Date; lastUsed: Date };
export async function gameDevices(userId: number): Promise<GameDevice[]> {
  return db()<GameDevice[]>`
    select id, device, created_at as "createdAt", last_used_at as "lastUsed"
    from game_tokens where user_id = ${userId} and expires_at > now() order by last_used_at desc`;
}

// ───────── Миры ─────────

export type WorldInfo = {
  id: string;
  name: string;
  region: string;
  status: 'open' | 'closed';
  /** Пилоты, заходившие в мир за 10 минут. */
  online: number;
  /** Всего пилотов в мире и сколько он вмещает; load — заполненность, %. */
  pilots: number;
  capacity: number;
  load: number;
  full: boolean;
  /** Можно ли войти: мир открыт, и в нём есть свой пилот или свободное место. */
  joinable: boolean;
  mine: { name: string; level: number; location: string } | null;
};

export async function worldsFor(userId: number): Promise<WorldInfo[]> {
  const rows = await db()<(Omit<WorldInfo, 'mine' | 'full'> & { capacity: number; c_name: string | null; c_level: number | null; c_loc: string | null })[]>`
    select w.id, w.name, w.region, w.status, w.capacity,
      (select count(*)::int from galaxy_characters c where c.world_id = w.id and c.seen_at > now() - interval '10 minutes') as online,
      (select count(*)::int from galaxy_characters c where c.world_id = w.id) as pilots,
      me.name as c_name, me.level as c_level, me.location as c_loc
    from galaxy_worlds w
    left join galaxy_characters me on me.world_id = w.id and me.user_id = ${userId}
    order by w.sort, w.id`;
  return rows.map((r) => {
    const full = r.pilots >= r.capacity;
    return {
      id: r.id,
      name: r.name,
      region: r.region,
      status: r.status,
      online: r.online,
      pilots: r.pilots,
      capacity: r.capacity,
      load: Math.min(100, Math.round((r.pilots / Math.max(1, r.capacity)) * 100)),
      full,
      joinable: r.status === 'open' && (!!r.c_name || !full),
      mine: r.c_name ? { name: r.c_name, level: r.c_level ?? 1, location: r.c_loc ?? '' } : null,
    };
  });
}

async function openWorld(tx: Tx | ReturnType<typeof db>, world: string) {
  if (!WORLD_RE.test(world)) throw new GxError('Нет такого мира', 404, 'world');
  const [w] = await tx<{ id: string; name: string; status: string; capacity: number }[]>`select id, name, status, capacity from galaxy_worlds where id = ${world}`;
  if (!w) throw new GxError('Нет такого мира', 404, 'world');
  if (w.status !== 'open') throw new GxError(`Мир «${w.name}» сейчас закрыт`, 503, 'closed');
  return w;
}

// ───────── Пилот ─────────

type CharRow = {
  id: number;
  world_id: string;
  name: string;
  origin: Origin;
  hue: number;
  look: unknown;
  level: number;
  xp: number;
  credits: number;
  location: string;
  hold_lvl: number;
  drill_lvl: number;
  engine_lvl: number;
  job: 'travel' | 'mine' | null;
  job_route: string[] | null;
  job_start: Date | null;
  job_end: Date | null;
  job_seed: number | null;
  stats: Record<string, number>;
  act_window: Date;
  act_count: number;
};
type MissionRow = { id: number; offer: string; kind: 'deliver' | 'courier'; station: string; target: string; item: string | null; qty: number; reward: number; xp: number; status: Mission['status'] };

async function loadChar(tx: Tx, userId: number, world: string, now: number): Promise<(Char & { row: CharRow }) | null> {
  const [r] = await tx<CharRow[]>`select * from galaxy_characters where user_id = ${userId} and world_id = ${world} for update`;
  if (!r) return null;
  const today = `${dayKey(now)}:%`;
  const [cargo, missions] = await Promise.all([
    tx<{ item: string; qty: number }[]>`select item, qty from galaxy_cargo where character_id = ${r.id}`,
    tx<MissionRow[]>`select id, offer, kind, station, target, item, qty, reward, xp, status from galaxy_missions
                     where character_id = ${r.id} and (status = 'active' or offer like ${today})`,
  ]);
  return {
    row: r,
    id: r.id,
    world: r.world_id,
    name: r.name,
    origin: r.origin,
    hue: r.hue,
    look: cleanLook(r.look),
    level: r.level,
    xp: r.xp,
    credits: Number(r.credits),
    location: r.location,
    hold: r.hold_lvl,
    drill: r.drill_lvl,
    engine: r.engine_lvl,
    job:
      r.job && r.job_start && r.job_end
        ? { kind: r.job, route: r.job_route ?? [r.location], start: r.job_start.getTime(), end: r.job_end.getTime(), seed: r.job_seed ?? 0 }
        : null,
    cargo: Object.fromEntries(cargo.filter((x) => isItem(x.item)).map((x) => [x.item, x.qty])) as Partial<Record<ItemId, number>>,
    missions: missions.map((m) => ({ ...m, item: m.item && isItem(m.item) ? m.item : null })),
    stats: r.stats ?? {},
  };
}

async function saveChar(tx: Tx, before: Char, c: Char) {
  const j = c.job;
  await tx`
    update galaxy_characters set
      level = ${c.level}, xp = ${c.xp}, credits = ${c.credits}, location = ${c.location},
      hold_lvl = ${c.hold}, drill_lvl = ${c.drill}, engine_lvl = ${c.engine},
      job = ${j?.kind ?? null}, job_route = ${j ? j.route : null}, job_start = ${j ? new Date(j.start) : null},
      job_end = ${j ? new Date(j.end) : null}, job_seed = ${j?.seed ?? null},
      stats = ${tx.json(c.stats)}
    where id = ${c.id}`;
  if (JSON.stringify(before.cargo) !== JSON.stringify(c.cargo)) {
    await tx`delete from galaxy_cargo where character_id = ${c.id}`;
    const rows = Object.entries(c.cargo)
      .filter(([, q]) => (q ?? 0) > 0)
      .map(([item, qty]) => ({ character_id: c.id, item, qty: qty! }));
    if (rows.length) await tx`insert into galaxy_cargo ${tx(rows)}`;
  }
  for (const m of c.missions) {
    if (m.id === undefined) {
      await tx`
        insert into galaxy_missions (character_id, offer, kind, station, target, item, qty, reward, xp)
        values (${c.id}, ${m.offer}, ${m.kind}, ${m.station}, ${m.target}, ${m.item}, ${m.qty}, ${m.reward}, ${m.xp})`;
    } else if (before.missions.find((x) => x.id === m.id)?.status !== m.status) {
      await tx`update galaxy_missions set status = ${m.status}, done_at = now() where id = ${m.id} and character_id = ${c.id}`;
    }
  }
}

async function nearby(tx: Tx, c: Char) {
  return tx<{ name: string; level: number; hue: number; origin: string; busy: string | null }[]>`
    select name, level, hue, origin, job as busy from galaxy_characters
    where world_id = ${c.world} and location = ${c.location} and id <> ${c.id}
      and seen_at > now() - interval '5 minutes' and (job is null or job <> 'travel' or job_end < now())
    order by seen_at desc limit 12`;
}

async function fullView(tx: Tx, c: Char, now: number, events: GxEvent[]) {
  const [w] = await tx<{ id: string; name: string; online: number }[]>`
    select id, name, (select count(*)::int from galaxy_characters where world_id = ${c.world} and seen_at > now() - interval '10 minutes') as online
    from galaxy_worlds where id = ${c.world}`;
  return { world: w, pilot: charView(c, now), nearby: await nearby(tx, c), events };
}

export type CreateInput = { world: string; name: string; origin: string; hue: number; look?: unknown };

export async function createChar(userId: number, input: CreateInput) {
  const name = cleanName(input.name);
  if (!NAME_RE.test(name)) throw new GxError('Имя пилота: 3–16 знаков — буквы, цифры, пробел, _ или -');
  if (!isOrigin(input.origin)) throw new GxError('Выберите происхождение пилота');
  if (input.look !== undefined && !isLookInput(input.look)) throw new GxError('Неверная внешность пилота');
  const look = cleanLook(input.look);
  const hue = cleanHue(input.hue);
  return db().begin(async (tx) => {
    const w = await openWorld(tx, input.world);
    const [{ n }] = await tx<{ n: number }[]>`select count(*)::int as n from galaxy_characters where world_id = ${w.id}`;
    if (n >= w.capacity) throw new GxError(`Мир «${w.name}» заполнен — выберите другой`, 409, 'full');
    const c = newChar(w.id, name, input.origin as Origin, hue, look);
    try {
      await tx`
        insert into galaxy_characters (user_id, world_id, name, origin, hue, look, credits, location)
        values (${userId}, ${w.id}, ${c.name}, ${c.origin}, ${c.hue}, ${c.look === null ? null : tx.json(c.look as never)}, ${c.credits}, ${c.location})`;
    } catch (e) {
      const err = e as { code?: string; constraint_name?: string };
      if (err.code === '23505') {
        throw new GxError(err.constraint_name === 'galaxy_characters_name_key' ? 'Это имя в мире уже занято' : 'У вас уже есть пилот в этом мире', 409, 'exists');
      }
      throw e;
    }
    const now = Date.now();
    const loaded = (await loadChar(tx, userId, w.id, now))!;
    return fullView(tx, loaded, now, [{ t: 'welcome', text: `Пилот ${c.name} прибыл на ${nodeById(c.location)?.name}` }]);
  });
}

/** Внешность пилота и цвет. На правила мира не влияет, поэтому меняется свободно (имя и прогресс — нет). */
export async function updateLook(userId: number, world: string, input: { look?: unknown; hue?: unknown }) {
  if (input.look !== undefined && !isLookInput(input.look)) throw new GxError('Неверная внешность пилота');
  const look = input.look === undefined ? undefined : cleanLook(input.look);
  return db().begin(async (tx) => {
    await openWorld(tx, world);
    const [r] = await tx<{ id: number }[]>`select id from galaxy_characters where user_id = ${userId} and world_id = ${world} for update`;
    if (!r) throw new GxError('В этом мире у вас ещё нет пилота', 404, 'nochar');
    if (look !== undefined) await tx`update galaxy_characters set look = ${look === null ? null : tx.json(look as never)} where id = ${r.id}`;
    if (input.hue !== undefined) await tx`update galaxy_characters set hue = ${cleanHue(input.hue)} where id = ${r.id}`;
    const now = Date.now();
    const c = (await loadChar(tx, userId, world, now))!;
    return fullView(tx, c, now, []);
  });
}

/** Состояние пилота «на сейчас». Полёт и добыча завершаются здесь, если их время вышло. */
export async function getState(userId: number, world: string) {
  return db().begin(async (tx) => {
    await openWorld(tx, world);
    const now = Date.now();
    const c = await loadChar(tx, userId, world, now);
    if (!c) throw new GxError('В этом мире у вас ещё нет пилота', 404, 'nochar');
    const s = settle(c, now);
    if (s.events.length) await saveChar(tx, c, s.c);
    await tx`update galaxy_characters set seen_at = now() where id = ${c.id}`;
    return fullView(tx, s.c, now, s.events);
  });
}

export async function doAction(userId: number, world: string, a: Action) {
  return db().begin(async (tx) => {
    await openWorld(tx, world);
    const now = Date.now();
    const c = await loadChar(tx, userId, world, now);
    if (!c) throw new GxError('В этом мире у вас ещё нет пилота', 404, 'nochar');
    // Не больше ACTIONS_PER_MIN действий в минуту на пилота.
    const fresh = now - c.row.act_window.getTime() > 60_000;
    if (!fresh && c.row.act_count >= ACTIONS_PER_MIN) throw new GxError('Слишком много действий подряд — подождите немного', 429, 'rate');
    await tx`update galaxy_characters set seen_at = now(),
      act_window = ${fresh ? new Date(now) : c.row.act_window}, act_count = ${fresh ? 1 : c.row.act_count + 1} where id = ${c.id}`;
    const s = settle(c, now);
    const r = act(s.c, a, now, randomInt(2 ** 31));
    if (!r.ok) {
      if (s.events.length) await saveChar(tx, c, s.c);
      return { ok: false as const, error: r.error, ...(await fullView(tx, s.c, now, s.events)) };
    }
    await saveChar(tx, c, r.c);
    // Новые миссии получили id в базе — перечитываем, чтобы клиент мог их сдать.
    const after = (await loadChar(tx, userId, world, now))!;
    return { ok: true as const, ...(await fullView(tx, after, now, [...s.events, ...r.events])) };
  });
}

/** Тело запроса действия → Action. Всё лишнее отбрасывается. */
export function parseAction(x: unknown): Action | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Record<string, unknown>;
  const int = (v: unknown) => (Number.isSafeInteger(v) && (v as number) > 0 ? (v as number) : null);
  const str = (v: unknown, re: RegExp) => (typeof v === 'string' && re.test(v) ? v : null);
  switch (o.type) {
    case 'travel': {
      const to = str(o.to, /^[a-z0-9-]{2,32}$/);
      return to ? { type: 'travel', to } : null;
    }
    case 'mine':
    case 'stop':
      return { type: o.type };
    case 'sell': {
      const qty = int(o.qty);
      return isItem(o.item) && qty && qty <= 100_000 ? { type: 'sell', item: o.item, qty } : null;
    }
    case 'upgrade':
      return o.module === 'hold' || o.module === 'drill' || o.module === 'engine' ? { type: 'upgrade', module: o.module } : null;
    case 'accept': {
      const offer = str(o.offer, /^\d{4}-\d{2}-\d{2}:[a-z0-9-]{2,32}:\d$/);
      return offer ? { type: 'accept', offer } : null;
    }
    case 'complete':
    case 'abandon': {
      const mission = int(o.mission);
      return mission ? { type: o.type, mission } : null;
    }
    default:
      return null;
  }
}
