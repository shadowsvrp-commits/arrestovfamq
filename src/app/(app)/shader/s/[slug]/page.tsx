import { redirect } from 'next/navigation';
import { requireMember } from '@/lib/guard';
import { ctxBySlug, visibleChannels } from '@/lib/shader/server';

/** Открываем первый текстовый канал в категориях (как приветственный в Discord). */
export default async function ServerIndex({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const me = await requireMember(`/shader/s/${slug}`);
  const ctx = await ctxBySlug(slug, me);
  if (!ctx) redirect('/shader/s');
  const list = visibleChannels(ctx).filter((c) => c.kind === 'text');
  const cats = new Map(ctx.channels.filter((c) => c.kind === 'category').map((c) => [c.id, c.position]));
  const sorted = [...list].sort((a, b) => {
    const pa = a.parentId === null ? 1e9 : (cats.get(a.parentId) ?? 0);
    const pb = b.parentId === null ? 1e9 : (cats.get(b.parentId) ?? 0);
    return pa - pb || a.position - b.position;
  });
  const first = sorted.find((c) => c.name === 'навигация') ?? sorted[0];
  redirect(first ? `/shader/s/${slug}/${first.id}` : `/shader/s/${slug}/settings`);
}
