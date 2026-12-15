export const XP = { arrest: 10, video: 15, event: 5 } as const;
export const XP_PER_LEVEL = 50;

export function levelInfo(xp: number) {
  const inLevel = xp % XP_PER_LEVEL;
  return {
    level: Math.floor(xp / XP_PER_LEVEL) + 1,
    inLevel,
    toNext: XP_PER_LEVEL - inLevel,
    pct: Math.round((inLevel / XP_PER_LEVEL) * 100),
  };
}
