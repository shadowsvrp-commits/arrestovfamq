import 'server-only';
import { hash, verify } from '@node-rs/argon2';

// Параметры Argon2id по рекомендации OWASP: 19 MiB памяти, 2 прохода.
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, OPTIONS);
}

let dummy: Promise<string> | null = null;

/** Проверка пароля. Если аккаунта нет, сверяем с фиктивным хешем, чтобы время ответа не выдавало ник. */
export async function verifyPassword(storedHash: string | null, password: string): Promise<boolean> {
  if (!storedHash) {
    dummy ??= hashPassword('arrestov-timing-equalizer');
    await verify(await dummy, password).catch(() => false);
    return false;
  }
  return verify(storedHash, password).catch(() => false);
}
