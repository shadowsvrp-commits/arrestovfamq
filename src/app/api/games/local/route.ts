import { checkLocalSig, putLocal, readLocal } from '@/lib/games';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Только для разработки (STORAGE_DRIVER=local): хранилище частей установщика по подписанным ссылкам.
// На сайте части лежат в Supabase Storage, и этот маршрут отвечает 404.

const sig = (req: Request, act: 'get' | 'put') => {
  const u = new URL(req.url);
  const p = u.searchParams.get('p') ?? '';
  const ok = u.searchParams.get('a') === act && checkLocalSig(p, act, Number(u.searchParams.get('e')), u.searchParams.get('s') ?? '');
  return ok ? p : null;
};

export async function GET(req: Request) {
  const p = sig(req, 'get');
  if (!p) return new Response(null, { status: 404 });
  const data = await readLocal(p).catch(() => null);
  if (!data) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(data), { headers: { 'content-type': 'application/octet-stream', 'content-length': String(data.length) } });
}

export async function PUT(req: Request) {
  const p = sig(req, 'put');
  if (!p) return new Response(null, { status: 404 });
  const data = Buffer.from(await req.arrayBuffer());
  if (data.length > 45 * 1024 * 1024) return new Response(null, { status: 413 });
  await putLocal(p, data);
  return Response.json({ ok: true });
}
