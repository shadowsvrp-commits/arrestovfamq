import type { MetadataRoute } from 'next';

/** Чтобы сайт можно было поставить на телефон как приложение («На экран Домой»). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Arrestov famq',
    short_name: 'Arrestov',
    description: 'Много шумишь? Долго сидишь.',
    lang: 'ru',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#08080A',
    theme_color: '#08080A',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
