/**
 * Цветовые темы сайта. Основа — графит и серебро, как в SHADER; тема меняет подсветку фона,
 * свечение активного пункта меню и оттенок 3D-сцены на главной.
 * Выбор хранится в cookie, чтобы страница сразу приходила в нужном цвете.
 */
export const THEMES = [
  // Как в SHADER: спокойный графит почти без цвета — тема по умолчанию
  { id: 'graphite', label: 'Графит', dot: 'linear-gradient(135deg, #d7dae0, #3a3d45)', star: '#e6e8ec', ring: '#cfd2d8', spark: '#b8bcc4', tint: '#6c7079', tint2: '#2f3238', irid: 0.15 },
  { id: 'silver', label: 'Серебро', dot: 'linear-gradient(135deg, #ffffff, #8d929b)', star: '#f3f5f9', ring: '#e8ebf1', spark: '#e9edf6', tint: '#9aa6bd', tint2: '#5a6274', irid: 0.35 },
  { id: 'violet', label: 'Аметист', dot: 'linear-gradient(135deg, #e9d5ff, #7c3aed)', star: '#e8deff', ring: '#d9c9ff', spark: '#c4b5fd', tint: '#8b5cf6', tint2: '#d946ef', irid: 1 },
  { id: 'ruby', label: 'Рубин', dot: 'linear-gradient(135deg, #ffe4e6, #e11d48)', star: '#ffe2e6', ring: '#ffd0d7', spark: '#fda4af', tint: '#e11d48', tint2: '#f97316', irid: 0.8 },
  { id: 'sapphire', label: 'Сапфир', dot: 'linear-gradient(135deg, #e0f2fe, #2563eb)', star: '#deebff', ring: '#cfe2ff', spark: '#93c5fd', tint: '#2563eb', tint2: '#22d3ee', irid: 0.9 },
  { id: 'emerald', label: 'Изумруд', dot: 'linear-gradient(135deg, #d1fae5, #059669)', star: '#dcf7ea', ring: '#c4efd9', spark: '#86efac', tint: '#10b981', tint2: '#84cc16', irid: 0.75 },
] as const;

export type Theme = (typeof THEMES)[number];
export type ThemeId = Theme['id'];

export const THEME_COOKIE = 'arrestov_theme';
export const DEFAULT_THEME: ThemeId = 'graphite';

export const themeOf = (v: unknown): ThemeId => (THEMES.some((t) => t.id === v) ? (v as ThemeId) : DEFAULT_THEME);
export const themeById = (id: ThemeId): Theme => THEMES.find((t) => t.id === id) ?? THEMES[0];
