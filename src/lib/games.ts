import 'server-only';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { db } from './db';

// ───────── Каталог ─────────
// Игры магазина в лаунчере SHADER. Кто может скачать и запустить игру, решает сайт по аккаунту SHADER.

/** stage: open — играть может любой аккаунт SHADER; test — закрытый тест с уровня админки testerLevel. */
export type GameInfo = { id: string; name: string; tagline: string; about: string; stage: 'open' | 'test'; testerLevel: number; exe: string; uninstaller: string };

export const GAMES: readonly GameInfo[] = [
  {
    id: 'phantom-cards',
    name: 'Phantoms Elite Master',
    tagline: 'Открытый доступ · для всех аккаунтов SHADER',
    about: 'Коллекционная карточная RPG с тактическими боями. Вход — аккаунтом SHADER из лаунчера.',
    // Открытый выпуск: скачать и играть может любой аккаунт SHADER (заблокированные не входят вовсе).
    // Вернуть закрытый тест — stage: 'test', тогда доступ с уровня testerLevel.
    stage: 'open',
    testerLevel: 5,
    exe: 'PhantomCards.exe',
    uninstaller: 'Uninstall PhantomCards.exe',
  },
];

export const gameById = (id: string) => GAMES.find((g) => g.id === id) ?? null;

/**
 * 'test' — этому аккаунту можно ставить игру и играть, 'none' — нельзя.
 * Слово 'test' осталось со времён закрытого теста: так «можно играть» понимают лаунчер (≤1.5) и игра (≤1.3).
 */
export type Access = 'test' | 'none';

/** Доступ к игре: в открытом выпуске — любой вошедший аккаунт, в закрытом тесте — уровень админки не ниже testerLevel. */
export function accessTo(game: GameInfo, user: { staffLevel: number } | null): Access {
  if (!user) return 'none';
  if (game.stage === 'open') return 'test';
  return user.staffLevel >= game.testerLevel ? 'test' : 'none';
}

/** Почему нельзя скачать или запустить (для ответа API). */
export const noAccessText = (game: GameInfo) =>
  game.stage === 'open' ? 'Войдите в SHADER, чтобы играть' : 'Игра в закрытом тесте: доступ у администрации SHADER';

// ───────── Манифест выпуска ─────────
// Тот же договор, что проверяет лаунчер (shader-manifest.json из сборки игры).

const SEMVER = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const SHA = /^[a-f0-9]{64}$/;
const INSTALLER_RE = /^[A-Za-z0-9._-]{1,80}\.exe$/;
const MAX_INSTALLER = 2 * 1024 ** 3;
export const PART_MAX = 45 * 1024 * 1024;
const MAX_PARTS = 48;

export type Part = { size: number; sha256: string };
export type Manifest = {
  format: 'shader-manifest';
  manifestVersion: 1;
  id: string;
  name: string;
  version: string;
  releasedAt: string;
  notes: string;
  installer: { file: string; size: number; sha256: string; silentArgs: string[] };
  exe: string;
  uninstaller: string;
  installDirName: string;
  dataDirName: string;
  files: { path: string; size: number; sha256: string }[];
};

const isInt = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

export const isVersion = (v: unknown): v is string => typeof v === 'string' && SEMVER.test(v);

/** Проверить манифест из сборки. Возвращает чистую копию или текст ошибки. */
export function cleanManifest(raw: unknown, game: GameInfo): Manifest | string {
  const m = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  if (!m || m.format !== 'shader-manifest' || m.manifestVersion !== 1) return 'Это не манифест игры SHADER';
  if (m.id !== game.id) return 'Манифест от другой игры';
  if (!isVersion(m.version)) return 'Неверная версия';
  const inst = m.installer as Record<string, unknown> | undefined;
  if (!inst || typeof inst.file !== 'string' || !INSTALLER_RE.test(inst.file) || !isInt(inst.size, 1, MAX_INSTALLER) || typeof inst.sha256 !== 'string' || !SHA.test(inst.sha256)) {
    return 'Неверные данные установщика';
  }
  if (m.exe !== game.exe || m.uninstaller !== game.uninstaller) return 'Манифест не совпадает с каталогом SHADER';
  if (!Array.isArray(m.files) || m.files.length === 0 || m.files.length > 20000) return 'Нет списка файлов';
  const files: Manifest['files'] = [];
  for (const f of m.files as Record<string, unknown>[]) {
    if (!f || typeof f.path !== 'string' || f.path.length > 260 || !isInt(f.size, 0, MAX_INSTALLER) || typeof f.sha256 !== 'string' || !SHA.test(f.sha256)) return 'Неверный список файлов';
    files.push({ path: f.path, size: f.size, sha256: f.sha256 });
  }
  return {
    format: 'shader-manifest',
    manifestVersion: 1,
    id: game.id,
    name: str(m.name, 60) || game.name,
    version: m.version,
    releasedAt: str(m.releasedAt, 40),
    notes: str(m.notes, 4000),
    installer: { file: inst.file, size: inst.size, sha256: inst.sha256, silentArgs: ['/S'] },
    exe: game.exe,
    uninstaller: game.uninstaller,
    installDirName: str(m.installDirName, 60),
    dataDirName: str(m.dataDirName, 60),
    files,
  };
}

/** Части установщика: в сумме ровно размер установщика, каждая не больше PART_MAX. */
export function cleanParts(raw: unknown, total: number): Part[] | string {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_PARTS) return 'Неверный список частей';
  const parts: Part[] = [];
  let sum = 0;
  for (const p of raw as Record<string, unknown>[]) {
    if (!p || !isInt(p.size, 1, PART_MAX) || typeof p.sha256 !== 'string' || !SHA.test(p.sha256)) return 'Неверная часть установщика';
    parts.push({ size: p.size, sha256: p.sha256 });
    sum += p.size;
  }
  return sum === total ? parts : 'Части не складываются в установщик';
}

// ───────── Хранилище ─────────
// Закрытая корзина Supabase «games». Локально (STORAGE_DRIVER=local) — папка .data/games и подписанные ссылки сайта.

const BUCKET = 'games';
const LOCAL_DIR = path.join(process.cwd(), '.data', 'games');
const isLocal = () => process.env.STORAGE_DRIVER === 'local';
export const partPath = (game: string, version: string, i: number) => `${game}/${version}/part-${String(i).padStart(2, '0')}`;
const PATH_RE = /^[a-z0-9-]{2,32}\/\d{1,4}\.\d{1,4}\.\d{1,4}\/part-\d{2}$/;

let client: SupabaseClient | null = null;
function supabase(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Не заданы SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');
  client ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

/** Подпись локальной ссылки: путь, действие и срок. */
function localSig(p: string, act: 'get' | 'put', exp: number) {
  const secret = process.env.APP_SECRET;
  if (!secret) throw new Error('APP_SECRET не задан');
  return createHmac('sha256', secret).update(`${act}\n${p}\n${exp}`).digest('base64url');
}
export function checkLocalSig(p: string, act: 'get' | 'put', exp: number, sig: string): boolean {
  if (!isLocal() || !PATH_RE.test(p) || !Number.isFinite(exp) || exp < Date.now()) return false;
  const want = Buffer.from(localSig(p, act, exp));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}
const localUrl = (origin: string, p: string, act: 'get' | 'put', ttlMs: number) => {
  const exp = Date.now() + ttlMs;
  return `${origin}/api/games/local?p=${encodeURIComponent(p)}&a=${act}&e=${exp}&s=${localSig(p, act, exp)}`;
};
export const localFile = (p: string) => path.join(LOCAL_DIR, ...p.split('/'));
export async function putLocal(p: string, data: Buffer) {
  await mkdir(path.dirname(localFile(p)), { recursive: true });
  await writeFile(localFile(p), data);
}
export const readLocal = (p: string) => readFile(localFile(p));

/** Ссылки для загрузки частей из сборки (PUT, тело — байты части). */
export async function uploadUrls(origin: string, game: string, version: string, n: number): Promise<string[]> {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const p = partPath(game, version, i);
    if (isLocal()) {
      out.push(localUrl(origin, p, 'put', 2 * 3600_000));
      continue;
    }
    const { data, error } = await supabase().storage.from(BUCKET).createSignedUploadUrl(p, { upsert: true });
    if (error || !data) throw new Error(`Storage: ${error?.message ?? 'нет ссылки'}`);
    out.push(data.signedUrl);
  }
  return out;
}

/** Временные ссылки на скачивание частей. */
export async function downloadUrls(origin: string, game: string, version: string, n: number, ttlSec = 3600): Promise<string[]> {
  const paths = Array.from({ length: n }, (_, i) => partPath(game, version, i));
  if (isLocal()) return paths.map((p) => localUrl(origin, p, 'get', ttlSec * 1000));
  const { data, error } = await supabase().storage.from(BUCKET).createSignedUrls(paths, ttlSec);
  const urls = (data ?? []).map((d) => d.signedUrl);
  if (error || urls.length !== n || urls.some((u) => !u)) throw new Error(`Storage: ${error?.message ?? 'нет ссылки'}`);
  return urls as string[];
}

/** Размеры загруженных частей (null — части нет). */
export async function partSizes(game: string, version: string, n: number): Promise<(number | null)[]> {
  if (isLocal()) {
    return Promise.all(Array.from({ length: n }, (_, i) => stat(localFile(partPath(game, version, i))).then((s) => s.size).catch(() => null)));
  }
  const { data, error } = await supabase().storage.from(BUCKET).list(`${game}/${version}`, { limit: 100 });
  if (error) throw new Error(`Storage: ${error.message}`);
  const size = new Map((data ?? []).map((o) => [o.name, Number((o.metadata as { size?: number } | null)?.size ?? -1)]));
  return Array.from({ length: n }, (_, i) => size.get(partPath(game, version, i).split('/').pop()!) ?? null);
}

export async function removeVersion(game: string, version: string, n: number) {
  const paths = Array.from({ length: n }, (_, i) => partPath(game, version, i));
  if (isLocal()) {
    await Promise.all(paths.map((p) => unlink(localFile(p)).catch(() => {})));
    return;
  }
  await supabase().storage.from(BUCKET).remove(paths);
}

// ───────── Выпуски ─────────

export type Release = { version: string; manifest: Manifest; parts: Part[]; publishedAt: Date | null };

export async function liveRelease(game: string, version?: string): Promise<Release | null> {
  const rows = version
    ? await db()<{ version: string; manifest: Manifest; parts: Part[]; published_at: Date | null }[]>`
        select version, manifest, parts, published_at from game_releases where game = ${game} and version = ${version} and status = 'live'`
    : await db()<{ version: string; manifest: Manifest; parts: Part[]; published_at: Date | null }[]>`
        select version, manifest, parts, published_at from game_releases where game = ${game} and status = 'live'
        order by published_at desc limit 1`;
  const r = rows[0];
  return r ? { version: r.version, manifest: r.manifest, parts: r.parts, publishedAt: r.published_at } : null;
}

/** Оставляем две последние опубликованные версии (вторая — чтобы «Проверить файлы» работала у тех, кто не обновился). */
export async function pruneReleases(game: string, keep = 2) {
  const old = await db()<{ version: string; parts: Part[] }[]>`
    select version, parts from game_releases where game = ${game}
      and (status = 'live' and version not in (
             select version from game_releases where game = ${game} and status = 'live' order by published_at desc limit ${keep})
           or status = 'uploading' and created_at < now() - interval '1 day')`;
  for (const r of old) {
    await removeVersion(game, r.version, r.parts.length);
    await db()`delete from game_releases where game = ${game} and version = ${r.version}`;
  }
  return old.map((r) => r.version);
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
