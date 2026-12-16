// Настройки внешнего вида (как в SHADER). Хранятся в cookie, чтобы страница сразу приходила в нужном виде,
// без мигания. Это не данные аккаунта: у каждого устройства свои.

/** Эффекты: авто — полные, но без анимаций при «уменьшить движение»; эко — без размытия, 3D и анимаций. */
export const FX = ['auto', 'full', 'eco'] as const;
export type Fx = (typeof FX)[number];
export const FX_COOKIE = 'arrestov_fx';

export const DENSITY = ['cozy', 'compact'] as const;
export type Density = (typeof DENSITY)[number];
export const DENSITY_COOKIE = 'arrestov_density';

export const TEXT = ['m', 'l'] as const;
export type TextSize = (typeof TEXT)[number];
export const TEXT_COOKIE = 'arrestov_text';

const pick = <T extends string>(list: readonly T[], v: unknown): T => (list.includes(v as T) ? (v as T) : list[0]!);
export const fxOf = (v: unknown) => pick(FX, v);
export const densityOf = (v: unknown) => pick(DENSITY, v);
export const textOf = (v: unknown) => pick(TEXT, v);

/** Событие для живых частей страницы (3D-сцена): настройки поменялись. */
export const PREFS_EVENT = 'arrestov:prefs';

export function savePref(cookie: string, value: string) {
  document.cookie = `${cookie}=${value}; path=/; max-age=31536000; samesite=lax`;
}
