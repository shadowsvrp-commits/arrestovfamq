import { db } from '@/lib/db';
import { cleanManifest, cleanParts, gameById, isVersion, partSizes, pruneReleases, uploadUrls, type Part } from '@/lib/games';
import { buildAllowed, GAME_BUILD, verifyGithubToken } from '@/lib/oidc';
import { hit, retryAfter } from '@/lib/rate-limit';
import { ipKey } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const out = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers: HEADERS });
const fail = (error: string, status = 400) => out({ ok: false, error }, status);

/**
 * Выпуск игры в магазин SHADER — из сборки в GitHub Actions (release.yml игры), по её OIDC-токену.
 *  step=prepare: манифест и части установщика → ссылки для загрузки частей в закрытое хранилище;
 *  step=publish: сайт сверяет, что все части на месте, и открывает выпуск лаунчеру.
 */
export async function POST(req: Request) {
  const bucket = `build:game:${await ipKey()}`;
  if (await retryAfter(bucket, 30, 3600)) return fail('rate', 429);
  await hit(bucket);

  const token = /^Bearer (\S+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  const claims = token ? await verifyGithubToken(token, GAME_BUILD.audience).catch(() => null) : null;
  if (!claims || !buildAllowed(claims, GAME_BUILD)) return fail('forbidden', 403);

  const text = await req.text();
  if (text.length > 2_500_000) return fail('Слишком большой запрос', 413);
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return fail('Неверный JSON');
  }
  const game = gameById(String(b.game ?? ''));
  if (!game) return fail('Нет такой игры');
  const version = b.version;
  if (!isVersion(version)) return fail('Неверная версия');
  const origin = new URL(req.url).origin;

  if (b.step === 'prepare') {
    const manifest = cleanManifest(b.manifest, game);
    if (typeof manifest === 'string') return fail(manifest);
    if (manifest.version !== version) return fail('Версия манифеста не совпадает');
    const parts = cleanParts(b.parts, manifest.installer.size);
    if (typeof parts === 'string') return fail(parts);
    const [live] = await db()<{ status: string }[]>`select status from game_releases where game = ${game.id} and version = ${version}`;
    if (live?.status === 'live') return out({ ok: true, published: true });
    await db()`
      insert into game_releases (game, version, status, manifest, parts, run_id)
      values (${game.id}, ${version}, 'uploading', ${db().json(manifest)}, ${db().json(parts)}, ${String(claims.run_id ?? '')})
      on conflict (game, version) do update set manifest = excluded.manifest, parts = excluded.parts, run_id = excluded.run_id, created_at = now()`;
    return out({ ok: true, published: false, uploads: await uploadUrls(origin, game.id, version, parts.length) });
  }

  if (b.step === 'publish') {
    const [r] = await db()<{ status: string; parts: Part[] }[]>`select status, parts from game_releases where game = ${game.id} and version = ${version}`;
    if (!r) return fail('Сначала prepare', 404);
    if (r.status !== 'live') {
      const sizes = await partSizes(game.id, version, r.parts.length);
      const bad = r.parts.findIndex((p, i) => sizes[i] !== p.size);
      if (bad >= 0) return fail(`Часть ${bad} не загружена или другого размера (${sizes[bad] ?? 'нет'} вместо ${r.parts[bad]!.size})`, 409);
      await db()`update game_releases set status = 'live', published_at = now() where game = ${game.id} and version = ${version}`;
    }
    const removed = await pruneReleases(game.id);
    console.info('game release published', game.id, version, claims.run_id, removed);
    return out({ ok: true, published: true, removed });
  }

  return fail('Неизвестный шаг');
}
