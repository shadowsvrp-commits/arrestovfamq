import { HttpException } from '@nestjs/common';

/** Ошибка для приложения: код для логики и понятный текст для человека. */
export function fail(status: number, error: string, message: string, extra: Record<string, unknown> = {}): never {
  throw new HttpException({ error, message, ...extra }, status);
}
export function badRequest(message: string, error = 'invalid'): never {
  return fail(400, error, message);
}
export function unauthorized(message = 'Нужно войти заново'): never {
  return fail(401, 'unauthorized', message);
}
export function forbidden(message = 'Нет доступа'): never {
  return fail(403, 'forbidden', message);
}
export function notFound(message = 'Не найдено'): never {
  return fail(404, 'not_found', message);
}
export function conflict(message: string, error = 'conflict'): never {
  return fail(409, error, message);
}
