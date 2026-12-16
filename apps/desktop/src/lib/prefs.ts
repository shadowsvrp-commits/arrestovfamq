import { useSyncExternalStore } from 'react';
import type { Theme } from './types';

/** Настройки этого компьютера: тема, эффекты, экономия ресурсов. Хранятся локально. */
export type Prefs = { theme: Theme; effects: 'auto' | 'on' | 'off'; splash: boolean };
const KEY = 'shader:prefs';
const DEFAULTS: Prefs = { theme: 'graphite', effects: 'auto', splash: true };

let prefs: Prefs = (() => {
  try {
    return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>) };
  } catch {
    return DEFAULTS;
  }
})();
const subs = new Set<() => void>();

export function applyPrefs(p = prefs) {
  const root = document.documentElement;
  root.dataset.theme = p.theme;
  if (p.effects === 'auto') delete root.dataset.effects;
  else root.dataset.effects = p.effects;
}

export function setPrefs(next: Partial<Prefs>) {
  prefs = { ...prefs, ...next };
  localStorage.setItem(KEY, JSON.stringify(prefs));
  applyPrefs();
  subs.forEach((f) => f());
}
export const getPrefs = () => prefs;
export const usePrefs = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => prefs,
  );

/** Лёгкий режим: пользователь выключил эффекты или система просит меньше движения. */
export const lowMotion = () => prefs.effects === 'off' || (prefs.effects === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches);
