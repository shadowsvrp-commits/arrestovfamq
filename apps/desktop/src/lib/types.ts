export type Status = 'online' | 'idle' | 'dnd' | 'invisible';
export type Presence = 'online' | 'idle' | 'dnd' | 'offline';
export type Link = { label: string; url: string };
export type Privacy = { hideLinks?: boolean; hideBadges?: boolean; hideActivity?: boolean; hideCommunities?: boolean; hideJoined?: boolean };
export type Badge = { code: string; name: string; description: string };

export type Profile = {
  bio: string;
  status: Status | Presence | null;
  presence: Presence | null;
  statusText: string;
  links: Link[];
  avatar: string | null;
  avatarAnimated: boolean;
  banner: string | null;
  bannerAnimated: boolean;
  accent: string;
  bannerColor: string;
  frame: Frame;
  theme: Theme;
  effect: Effect;
  privacy?: Privacy;
};

export type Me = {
  id: number;
  username: string;
  displayName: string;
  email: string | null;
  emailVerified: boolean;
  phone: string | null;
  phoneVerified: boolean;
  createdAt: string;
  security: { mfa: boolean; passkeys: number };
  profile: Profile & { status: Status; privacy: Privacy };
  badges: Badge[];
};

export type PublicUser = {
  id: number;
  username: string;
  displayName: string;
  joinedAt: string | null;
  self: boolean;
  profile: Profile;
  badges: Badge[];
};

export type LoginResult =
  | { step: 'done'; token: string; deviceToken?: string; me: Me }
  | { step: 'mfa'; ticket: string }
  | { step: 'device'; ticket: string; sentTo: string | null; resendIn: number };

export type CodeStart = { ticket: string; sentTo: string | null; resendIn: number };

export const FRAMES = ['none', 'silver', 'chrome', 'glow', 'pulse', 'thorns'] as const;
export const THEMES = ['graphite', 'silver', 'amethyst', 'ice', 'crimson', 'emerald'] as const;
export const EFFECTS = ['none', 'shimmer', 'aurora', 'particles'] as const;
export type Frame = (typeof FRAMES)[number];
export type Theme = (typeof THEMES)[number];
export type Effect = (typeof EFFECTS)[number];

export const THEME_LABEL: Record<Theme, string> = { graphite: 'Графит', silver: 'Серебро', amethyst: 'Аметист', ice: 'Лёд', crimson: 'Гранат', emerald: 'Нефрит' };
export const FRAME_LABEL: Record<Frame, string> = { none: 'Без рамки', silver: 'Серебро', chrome: 'Хром', glow: 'Сияние', pulse: 'Пульс', thorns: 'Шипы' };
export const EFFECT_LABEL: Record<Effect, string> = { none: 'Без эффекта', shimmer: 'Блик', aurora: 'Сияние', particles: 'Искры' };
export const STATUS_LABEL: Record<Presence | 'invisible', string> = { online: 'В сети', idle: 'Отошёл', dnd: 'Не беспокоить', offline: 'Не в сети', invisible: 'Невидимка' };
