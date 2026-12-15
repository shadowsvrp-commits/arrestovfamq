import { SERVERS } from './servers';

/** Серверы, для которых бывает свой свод законов. */
export const LAW_SERVERS = SERVERS.filter((s) => s !== 'Другой');
export type LawServer = (typeof LAW_SERVERS)[number];

/** Правила проекта (ОПП, ПГС) одинаковы на всех серверах. */
export const ALL_SERVERS = 'Все сервера';
/** Свод, который показываем серверу, у которого своего пока нет. */
export const BASE_SERVER: LawServer = 'Memphis';

export function isLawServer(x: unknown): x is LawServer {
  return typeof x === 'string' && (LAW_SERVERS as readonly string[]).includes(x);
}

export const LAWS_COOKIE = 'laws_server';

export type LawDoc = {
  id: number;
  server: string;
  code: string;
  name: string;
  url: string | null;
  count: number;
  /** Свод взят из базовой редакции, а не с выбранного сервера. */
  fallback: boolean;
};

export type LawArticle = { doc: number; num: string; title: string; chapter: string; body: string };

/** Короткая ссылка на статью для постановлений: «УК 6.1 — Нанесение тяжких…». */
export type LawRef = { code: string; num: string; title: string };
