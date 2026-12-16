import 'reflect-metadata';
import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import { Controller, Get } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Response } from 'express';
import helmet from 'helmet';
import { AccountController } from './account/account.controller.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthGuard } from './auth/auth.guard.js';
import { AuthService } from './auth/auth.service.js';
import { Codes } from './auth/codes.service.js';
import { Passkeys } from './auth/passkeys.service.js';
import { SecondFactor } from './auth/second-factor.service.js';
import { Sessions } from './auth/sessions.service.js';
import { config } from './config.js';
import { sql } from './db/db.js';
import { redis } from './db/redis.js';
import { Notifier } from './notify/notifier.service.js';
import { Storage } from './users/storage.service.js';
import { UsersController } from './users/users.controller.js';

export const VERSION = '0.1.0';

@Controller()
class HealthController {
  @Get('health')
  async health() {
    await sql`select 1`;
    await redis.ping();
    return { ok: true, version: VERSION };
  }
}

/** Ошибки наружу — без внутренностей: код, понятный текст и, если есть, время ожидания. */
@Catch()
class Errors implements ExceptionFilter {
  private log = new Logger('Errors');
  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (e instanceof HttpException) {
      const status = e.getStatus();
      const body = e.getResponse();
      const out = typeof body === 'object' && body && 'message' in body && 'error' in body
        ? body
        : { error: status === 404 ? 'not_found' : status === 413 ? 'too_large' : 'error', message: status === 413 ? 'Файл слишком большой' : status === 404 ? 'Не найдено' : 'Запрос не выполнен' };
      if (status === 429 && 'retryAfter' in (out as object)) res.setHeader('Retry-After', String((out as unknown as { retryAfter: number }).retryAfter));
      return res.status(status).json(out);
    }
    const code = (e as { code?: string })?.code;
    if (code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'too_large', message: 'Файл слишком большой' });
    if (code?.startsWith?.('LIMIT_')) return res.status(400).json({ error: 'bad_upload', message: 'Неверная загрузка файла' });
    this.log.error(e instanceof Error ? e.stack : String(e));
    return res.status(500).json({ error: 'server_error', message: 'Что-то пошло не так. Попробуйте ещё раз.' });
  }
}

@Module({
  controllers: [HealthController, AuthController, AccountController, UsersController],
  providers: [Notifier, Codes, Sessions, SecondFactor, Passkeys, AuthService, AuthGuard, Storage],
})
class AppModule implements OnApplicationShutdown {
  async onApplicationShutdown() {
    await Promise.allSettled([sql.end({ timeout: 2 }), redis.quit()]);
  }
}

export async function createApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: config.NODE_ENV === 'test' ? false : ['log', 'warn', 'error'],
    bodyParser: false,
  });
  if (config.TRUST_PROXY) app.set('trust proxy', /^\d+$/.test(config.TRUST_PROXY) ? Number(config.TRUST_PROXY) : config.TRUST_PROXY);
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.useBodyParser('json', { limit: '64kb' });
  app.enableCors({
    origin: (origin, cb) => cb(null, !origin || config.corsOrigins.includes(origin)),
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Shader-Client'],
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    maxAge: 600,
  });
  app.useGlobalFilters(new Errors());
  app.enableShutdownHooks();
  return app;
}
