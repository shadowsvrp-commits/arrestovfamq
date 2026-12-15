'use client';

import { useEffect, useRef } from 'react';
import type { Layout } from '@/lib/docs';

const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(n * 10) / 10));

/**
 * Режим расстановки поверх листа: кнопки у блоков (выравнивание, выше/ниже) и перетаскивание печатей.
 * Сам лист ничего не знает об обработчиках — ловим события здесь, по data-атрибутам.
 */
export function PaperEditor({ layout, onChange, children }: { layout: Layout; onChange: (l: Layout) => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const current = useRef(layout);
  const drag = useRef<{ id: string; rect: DOMRect; dx: number; dy: number } | null>(null);

  useEffect(() => {
    current.current = layout;
  }, [layout]);

  function onClick(e: React.MouseEvent) {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    const blk = btn?.closest<HTMLElement>('[data-blk]');
    if (!btn || !blk) return;
    const key = blk.dataset.blk!;
    const act = btn.dataset.act;
    const l = current.current;
    if (act === 'l' || act === 'c' || act === 'r') {
      const align = { ...l.align };
      if (act === 'l') delete align[key];
      else align[key] = act;
      onChange({ ...l, align });
      return;
    }
    const keys = [...box.current!.querySelectorAll<HTMLElement>('[data-blk]')].map((el) => el.dataset.blk!);
    const i = keys.indexOf(key);
    const j = act === 'up' ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= keys.length) return;
    [keys[i], keys[j]] = [keys[j], keys[i]];
    onChange({ ...l, order: keys });
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-blk="${CSS.escape(key)}"]`)?.focus());
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    const el = (e.target as Element).closest('[data-drag]');
    const sheet = box.current?.querySelector('.sheet');
    if (!el || !sheet) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = sheet.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    // Тащим за то место, где взяли, а не за центр.
    drag.current = { id: el.getAttribute('data-drag')!, rect, dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - (r.top + r.height / 2) };
    document.body.classList.add('is-dragging');
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    const x = clamp(((e.clientX - d.dx - d.rect.left) / d.rect.width) * 100);
    const y = clamp(((e.clientY - d.dy - d.rect.top) / d.rect.height) * 100);
    const l = current.current;
    const next = { ...l, pos: { ...l.pos, [d.id]: { x, y } } };
    current.current = next;
    onChange(next);
  }

  function onPointerUp() {
    drag.current = null;
    document.body.classList.remove('is-dragging');
  }

  return (
    <div ref={box} className="paper-edit" onClick={onClick} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
      {children}
    </div>
  );
}
