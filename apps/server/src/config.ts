import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { z } from 'zod';

const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://127.0.0.1:6379'),
  /** 32+ случайных байта в base64. Шифрует секреты 2FA. Обязателен в продакшене. */
  APP_SECRET: z.string().optional(),
  PUBLIC_URL: z.string().url().default('http://localhost:4000'),
  CORS_ORIGINS: z.string().default('http://localhost:1420,tauri://localhost,http://tauri.localhost,https://tauri.localhost'),
  TRUST_PROXY: z.string().optional(),
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default('SHADER <no-reply@shader.app>'),
  SMSRU_API_ID: z.string().optional(),
  /** Куда складывать письма и SMS вместо отправки (разработка и тесты). */
  OUTBOX_DIR: z.string().optional(),
  MEDIA_DIR: z.string().default('var/media'),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('auto'),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY: z.string().optional(),
  S3_SECRET_KEY: z.string().optional(),
  S3_PUBLIC_URL: z.string().optional(),
  PASSKEY_RP_ID: z.string().default('localhost'),
  PASSKEY_RP_NAME: z.string().default('SHADER'),
  PASSKEY_ORIGINS: z.string().default('http://localhost:1420'),
});

function secret(env: z.infer<typeof schema>): Buffer {
  if (env.APP_SECRET) {
    const b = Buffer.from(env.APP_SECRET, 'base64');
    if (b.length < 32) throw new Error('APP_SECRET: нужно 32+ байта в base64 (openssl rand -base64 32)');
    return b;
  }
  if (env.NODE_ENV === 'production') throw new Error('APP_SECRET обязателен в продакшене');
  // В разработке ключ создаётся один раз и лежит рядом, вне git
  const file = 'var/dev-secret';
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, randomBytes(32).toString('base64'), { mode: 0o600 });
  }
  return Buffer.from(readFileSync(file, 'utf8'), 'base64');
}

function load() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(`Настройки сервера: ${first?.path.join('.')} — ${first?.message}`);
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production' && !env.SMTP_URL) throw new Error('SMTP_URL обязателен в продакшене: коды подтверждения уходят на почту');
  return {
    ...env,
    secret: secret(env),
    corsOrigins: list(env.CORS_ORIGINS),
    passkeyOrigins: list(env.PASSKEY_ORIGINS),
    smsEnabled: !!env.SMSRU_API_ID || !!env.OUTBOX_DIR,
    s3: env.S3_BUCKET && env.S3_ACCESS_KEY && env.S3_SECRET_KEY ? env : null,
  };
}

export const config = load();
export type Config = typeof config;
