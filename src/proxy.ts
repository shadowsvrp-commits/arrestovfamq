import { NextResponse, type NextRequest } from 'next/server';
import { appMode, PHONE_COOKIE } from '@/lib/config';

/**
 * В браузере сайт — одна страница: описание и «Скачать». Всё остальное открывается в приложении SHADER.
 * Это выбор вида по метке приложения в User-Agent, а не защита: права на всё по-прежнему проверяет сервер.
 * В браузере остаются: главная, проверка документа по QR (/d/…), запуск с телефона (/m), API, картинки и служебные файлы.
 */
const OPEN = /^\/(?:$|d\/|m$|api\/|shader\/bat-|icons\/|manifest\.webmanifest$|robots\.txt$|icon|apple-icon|opengraph-image)/;

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const mode = appMode(request.headers.get('user-agent') ?? '', request.cookies.get(PHONE_COOKIE)?.value);
  if (OPEN.test(pathname) || mode) return NextResponse.next();
  return NextResponse.redirect(new URL('/', request.url), 307);
}

export const config = {
  // Статику Next.js и файлы с расширением не трогаем.
  matcher: ['/((?!_next/|.*\\.[a-z0-9]{2,5}$).*)'],
};
