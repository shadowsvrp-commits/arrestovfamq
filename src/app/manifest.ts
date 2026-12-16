import type { MetadataRoute } from 'next';

/**
 * SHADER как приложение на телефоне: значок на экране «Домой», своё окно без строки браузера.
 * Запуск идёт через /m — там ставится метка приложения (см. lib/config.ts).
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'SHADER',
    short_name: 'SHADER',
    description: 'Серверы с каналами и ролями, голосовые комнаты, документы и памятка.',
    lang: 'ru',
    dir: 'ltr',
    start_url: '/m',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone'],
    background_color: '#060607',
    theme_color: '#060607',
    categories: ['social', 'productivity'],
    prefer_related_applications: false,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Серверы', url: '/m?to=/shader/s', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Памятка', url: '/m?to=/laws', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
      { name: 'Документы', url: '/m?to=/laws/ogp', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
    ],
  };
}
