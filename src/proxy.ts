import { NextResponse, type NextRequest } from 'next/server';
import { isAppUA } from '@/lib/config';

/**
 * В браузере сайт — одна страница: описание и «Скачать». Всё остальное открывается в приложении SHADER.
 * Это выбор вида по метке приложения в User-Agent, а не защита: права на всё по-прежнему проверяет сервер.
 * В браузере остаются: главная, проверка документа по QR (/d/…), API, картинки и служебные файлы.
 */
const OPEN = /^\/(?:$|d\/|api\/|shader\/bat-|icons\/|manifest\.webmanifest$|robots\.txt$|icon|apple-icon|opengraph-image)/;

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (OPEN.test(pathname) || isAppUA(request.headers.get('user-agent') ?? '')) return NextResponse.next();
  return NextResponse.redirect(new URL('/', request.url), 307);
}

export const config = {
  // Статику Next.js и файлы с расширением не трогаем.
  matcher: ['/((?!_next/|.*\\.[a-z0-9]{2,5}$).*)'],
};
