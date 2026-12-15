import { readLocalImage } from '@/lib/storage';

export const runtime = 'nodejs';

// Раздача скринов при STORAGE_DRIVER=local (разработка). В проде картинки отдаёт Supabase Storage.
export async function GET(_req: Request, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  const data = await readLocalImage(name);
  if (!data) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      'Content-Type': 'image/webp',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
