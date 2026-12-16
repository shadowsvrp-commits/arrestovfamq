import type { MetadataRoute } from 'next';

/** Описание SHADER для браузеров и системы (значок, цвета). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'SHADER',
    short_name: 'SHADER',
    description: 'Много шумишь? Долго сидишь.',
    lang: 'ru',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#060607',
    theme_color: '#060607',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
