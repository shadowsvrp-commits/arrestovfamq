import type { Role } from './roles';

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
  children: TreeNode[];
};
