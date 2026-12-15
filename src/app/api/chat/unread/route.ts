import { memberOrNull } from '@/lib/guard';
import { getChatUnread } from '@/lib/queries';

export const dynamic = 'force-dynamic';

/** Сколько непрочитанных в чате — для значка в меню. */
export async function GET() {
  const me = await memberOrNull();
  if (!me) return Response.json({ n: 0, ping: false }, { status: 401 });
  return Response.json(await getChatUnread(me), { headers: { 'Cache-Control': 'no-store' } });
}
