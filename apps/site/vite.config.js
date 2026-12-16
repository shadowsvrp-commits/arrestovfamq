import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// SITE_BASE=/shader/ для GitHub Pages; по умолчанию сайт живёт в корне домена
export default defineConfig({
  base: process.env.SITE_BASE ?? '/',
  publicDir: resolve(import.meta.dirname, '../../packages/brand/assets'),
  build: {
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        privacy: resolve(import.meta.dirname, 'privacy.html'),
        terms: resolve(import.meta.dirname, 'terms.html'),
      },
    },
  },
});
