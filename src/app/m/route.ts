import { NextResponse, type NextRequest } from 'next/server';
import { PHONE_COOKIE } from '@/lib/config';

export const dynamic = 'force-dynamic';

/** Куда можно попасть ярлыком: только свои разделы, без чужих адресов. */
const TO = /^\/(?:shader(?:\/[a-z0-9/_-]*)?|laws(?:\/[a-z0-9_-]+)?|staff|profile)$/i;

/**
 * Запуск SHADER с экрана «Домой» на телефоне (start_url и ярлыки манифеста).
 * Ставит метку приложения и открывает SHADER. Метка — выбор вида, а не доступ: права проверяет сервер.
 */
export function GET(request: NextRequest) {
  const to = request.nextUrl.searchParams.get('to') ?? '';
  // #app — метка для страницы: запуск с ярлыка разрешён, даже если система открыла его во вкладке браузера.
  const res = NextResponse.redirect(new URL(`${TO.test(to) ? to : '/shader'}#app`, request.url), 303);
  res.cookies.set(PHONE_COOKIE, '1', {
    path: '/',
    maxAge: 60 * 60 * 24 * 400,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
  });
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
