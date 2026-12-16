import type { z } from 'zod';
import { badRequest } from './errors.js';

/** Проверить тело запроса по схеме; первая ошибка уходит человеку как есть. */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data ?? {});
  if (!r.success) badRequest(r.error.issues[0]?.message ?? 'Проверьте данные');
  return r.data;
}

/** Убрать управляющие символы и символы смены направления текста — ими подделывают ники и ссылки. */
export const cleanText = (s: string) =>
  s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‏‪-‮⁦-⁩﻿]/g, '')
    .replace(/\r\n?/g, '\n');
export const oneLine = (s: string) => cleanText(s).replace(/\s+/g, ' ').trim();
