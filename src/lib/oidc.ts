import { createPublicKey, verify, type JsonWebKey } from 'node:crypto';

/**
 * Проверка OIDC-токенов GitHub Actions. Такой токен GitHub выдаёт сборке и подписывает своим ключом:
 * в нём сказано, какой репозиторий, ветка и файл сборки его получили. Подделать его без ключа GitHub нельзя,
 * поэтому сборке не нужен общий пароль с сайтом.
 */
export const GITHUB_ISSUER = 'https://token.actions.githubusercontent.com';

export type Jwk = JsonWebKey & { kid?: string };
export type KeySource = (fresh?: boolean) => Promise<Jwk[]>;
export type Claims = Record<string, unknown>;

let cached: { at: number; keys: Jwk[] } | null = null;

/** Открытые ключи GitHub (кешируются на 10 минут; незнакомый kid — перечитываем). */
export const githubKeys: KeySource = async (fresh = false) => {
  if (!fresh && cached && Date.now() - cached.at < 10 * 60_000) return cached.keys;
  const res = await fetch(`${GITHUB_ISSUER}/.well-known/jwks`, {
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`jwks ${res.status}`);
  const body = (await res.json()) as { keys?: unknown };
  const keys = Array.isArray(body.keys) ? (body.keys as Jwk[]) : [];
  cached = { at: Date.now(), keys };
  return keys;
};

function part(s: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(Buffer.from(s, 'base64url').toString('utf8')) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Подпись, срок и адресат токена. Возвращает утверждения или null — без объяснений, почему нет. */
export async function verifyGithubToken(token: string, audience: string, keys: KeySource = githubKeys, now = Date.now()): Promise<Claims | null> {
  if (token.length > 8192) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((p) => !/^[A-Za-z0-9_-]+$/.test(p))) return null;
  const head = part(parts[0]!);
  const claims = part(parts[1]!);
  if (!head || !claims || head.alg !== 'RS256' || typeof head.kid !== 'string') return null;

  let jwk = (await keys()).find((k) => k.kid === head.kid);
  if (!jwk) jwk = (await keys(true)).find((k) => k.kid === head.kid);
  if (!jwk || jwk.kty !== 'RSA') return null;

  let ok = false;
  try {
    const key = createPublicKey({ key: jwk, format: 'jwk' });
    ok = verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2]!, 'base64url'));
  } catch {
    return null;
  }
  if (!ok) return null;

  const t = Math.floor(now / 1000);
  const aud = claims.aud;
  if (claims.iss !== GITHUB_ISSUER) return null;
  if (!(aud === audience || (Array.isArray(aud) && aud.includes(audience)))) return null;
  if (typeof claims.exp !== 'number' || claims.exp < t) return null;
  if (typeof claims.nbf === 'number' && claims.nbf > t + 60) return null;
  if (typeof claims.iat === 'number' && claims.iat > t + 60) return null;
  return claims;
}

/**
 * Кому сайт отдаёт ключ подписи SHADER для Android: только сборке android.yml из ветки main
 * репозитория приложения, на серверах GitHub. Номера репозитория и владельца не меняются при переименовании,
 * и чужой репозиторий с тем же именем их не получит.
 */
export const ANDROID_BUILD = {
  audience: 'shader-android-signing',
  repository: 'shadowsvrp-commits/arrestov',
  repositoryId: '1497516036',
  ownerId: '300860355',
  workflowRef: 'shadowsvrp-commits/arrestov/.github/workflows/android.yml@refs/heads/main',
  ref: 'refs/heads/main',
  events: ['push', 'workflow_dispatch'],
} as const;

/**
 * Кто выкладывает выпуски Phantoms Elite Master в магазин SHADER: только release.yml из ветки main
 * закрытого репозитория игры, на серверах GitHub.
 */
export const GAME_BUILD = {
  audience: 'shader-game-release',
  repository: 'shadowsvrp-commits/phantom-cards',
  repositoryId: '1500496706',
  ownerId: '300860355',
  workflowRef: 'shadowsvrp-commits/phantom-cards/.github/workflows/release.yml@refs/heads/main',
  ref: 'refs/heads/main',
  events: ['push', 'workflow_dispatch'],
} as const;

type BuildPolicy = { repository: string; repositoryId: string; ownerId: string; workflowRef: string; ref: string; events: readonly string[] };

export function buildAllowed(c: Claims, b: BuildPolicy): boolean {
  return (
    c.repository === b.repository &&
    String(c.repository_id) === b.repositoryId &&
    String(c.repository_owner_id) === b.ownerId &&
    c.ref === b.ref &&
    c.workflow_ref === b.workflowRef &&
    (b.events as readonly unknown[]).includes(c.event_name) &&
    c.runner_environment === 'github-hosted'
  );
}

export function androidBuildAllowed(c: Claims): boolean {
  const b = ANDROID_BUILD;
  return (
    c.repository === b.repository &&
    String(c.repository_id) === b.repositoryId &&
    String(c.repository_owner_id) === b.ownerId &&
    c.ref === b.ref &&
    c.workflow_ref === b.workflowRef &&
    (b.events as readonly unknown[]).includes(c.event_name) &&
    c.runner_environment === 'github-hosted'
  );
}
