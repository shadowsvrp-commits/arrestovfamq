import type { Role } from './roles';
import type { Platform, VideoKind } from './video';

export type Person = { id: number; nick: string; role: Role; avatar?: string | null; frame?: string | null };

export const FRAMES = ['silver', 'gold', 'crimson', 'azure', 'emerald', 'violet'] as const;
export type Frame = (typeof FRAMES)[number];
export const FRAME_LABEL: Record<Frame, string> = {
  silver: 'Серебро',
  gold: 'Золото',
  crimson: 'Багровый',
  azure: 'Лазурь',
  emerald: 'Изумруд',
  violet: 'Аметист',
};
export const isFrame = (x: unknown): x is Frame => typeof x === 'string' && (FRAMES as readonly string[]).includes(x);

export type EventInfo = {
  id: number;
  title: string;
  startsAt: string; // ISO
  whenLabel: string;
  open: boolean; // можно отмечаться
  attendees: Person[];
  imGoing: boolean;
};

export type ArrestItem = {
  id: number;
  caseNo: string;
  server: string;
  staticId: string;
  suspect: string | null; // кого задержали
  reason: string | null; // как и за что
  imageUrl: string;
  at: string;
  timeLabel: string;
  officerNick: string | null;
  officerRole: Role | null;
  respects: number;
  mine: boolean;
};

export type ChatMessage = {
  id: number;
  /** У удалённого сообщения — пустая строка. */
  body: string;
  time: string;
  /** Когда написано, мс с 1970 — чтобы знать, можно ли ещё править. */
  at: number;
  /** День по МСК, «2026-12-15»: для разделителей «Сегодня», «Вчера». */
  day: string;
  userId: number | null;
  nick: string;
  role: Role | null;
  avatar: string | null;
  frame: string | null;
  /** На что ответили: кусок текста и автор. */
  replyTo: { id: number; nick: string; body: string } | null;
  edited: boolean;
  deleted: boolean;
};

export type VideoItem = {
  id: number;
  title: string;
  url: string;
  platform: Platform;
  kind: VideoKind;
  embed: string | null;
  thumb: string | null;
  authorNick: string | null;
  canDelete: boolean;
};

export type Stats = { arrests: number; videos: number; events: number; xp: number };

export type TreeNode = {
  id: number;
  nick: string;
  role: Role;
  title: string | null; // должность: «кто что»
  note: string | null; // заметка: «как»
  userId: number | null; // привязанный аккаунт
  avatar: string | null;
  frame: Frame;
  parentId: number | null;
  position: number;
  level: number | null; // уровень, если есть аккаунт
  children: TreeNode[];
};
