import { db } from '@/lib/db';
import { androidBuildAllowed, ANDROID_BUILD, verifyGithubToken } from '@/lib/oidc';
import { hit, retryAfter } from '@/lib/rate-limit';
import { ipKey } from '@/lib/request';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const no = (status: number) => Response.json({ ok: false }, { status, headers: HEADERS });

/**
 * Ключ подписи SHADER для Android — сборке в GitHub Actions (android.yml), по её OIDC-токену.
 * Ключ один на все версии: только так новая версия ставится поверх старой с сохранением входа.
 */
export async function POST(req: Request) {
  const bucket = `build:android:${await ipKey()}`;
  if (await retryAfter(bucket, 20, 3600)) return no(429);
  await hit(bucket);

  const token = /^Bearer (\S+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  const claims = token ? await verifyGithubToken(token, ANDROID_BUILD.audience).catch(() => null) : null;
  if (!claims || !androidBuildAllowed(claims)) return no(403);

  const [row] = await db()<{ value: Record<string, unknown> }[]>`
    select value from build_secrets where name = 'android-signing'`;
  if (!row) return no(404);
  console.info('android signing key issued', claims.run_id, claims.sha);
  return Response.json({ ok: true, ...row.value }, { headers: HEADERS });
}
