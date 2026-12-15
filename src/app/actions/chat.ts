'use server';

import { db } from '@/lib/db';
import { fmtTime } from '@/lib/format';
import { memberOrNull } from '@/lib/guard';
import type { ChatMessage } from '@/lib/types';

export type SendResult = { ok: true; message: ChatMessage } | { ok: false; error: string };

export async function sendMessage(raw: string): Promise<SendResult> {
  const me = await memberOrNull();
  if (!me) return { ok: false, error: 'Чат только для участников' };
  const body = String(raw ?? '').replace(/\r\n/g, '\n').trim();
  if (!body) return { ok: false, error: 'Пустое сообщение' };
  if (body.length > 500) return { ok: false, error: 'Максимум 500 символов' };

  const [recent] = await db()<{ n: number; last: Date | null }[]>`
    select count(*)::int as n, max(created_at) as last
    from messages where user_id = ${me.id} and created_at > now() - interval '1 minute'`;
  if (recent?.last && Date.now() - recent.last.getTime() < 1000) return { ok: false, error: 'Не так быстро' };
  if ((recent?.n ?? 0) >= 20) return { ok: false, error: 'Слишком много сообщений, подождите минуту' };

  const [row] = await db()<{ id: number; created_at: Date }[]>`
    insert into messages (user_id, body) values (${me.id}, ${body}) returning id, created_at`;
  return {
    ok: true,
    message: {
      id: row!.id, body, time: fmtTime(row!.created_at), userId: me.id, nick: me.nick, role: me.role,
      avatar: me.avatar, frame: me.frame,
    },
  };
}
