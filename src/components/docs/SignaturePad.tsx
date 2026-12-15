'use client';

import { Eraser, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

const W = 600;
const H = 220;
const INK = '#1c2f8f';

/** Рисуем подпись мышью или пальцем. Отдаём PNG с прозрачным фоном, обрезанный по краям росчерка. */
export function SignaturePad({ onSave, onClose }: { onSave: (dataUrl: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [empty, setEmpty] = useState(true);
  const last = useRef<{ x: number; y: number; mx: number; my: number } | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
    const c = canvas.current!;
    const k = Math.min(3, window.devicePixelRatio || 1);
    c.width = W * k;
    c.height = H * k;
    const ctx = c.getContext('2d')!;
    ctx.scale(k, k);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
  }, []);

  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  }

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = point(e);
    last.current = { ...p, mx: p.x, my: p.y };
    const ctx = e.currentTarget.getContext('2d')!;
    ctx.beginPath();
    ctx.fillStyle = INK;
    ctx.arc(p.x, p.y, 1.3, 0, Math.PI * 2);
    ctx.fill();
    setEmpty(false);
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    const l = last.current;
    if (!l) return;
    const ctx = e.currentTarget.getContext('2d')!;
    for (const ev of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) {
      const r = e.currentTarget.getBoundingClientRect();
      const p = { x: ((ev.clientX - r.left) / r.width) * W, y: ((ev.clientY - r.top) / r.height) * H };
      const mx = (l.x + p.x) / 2;
      const my = (l.y + p.y) / 2;
      // Чем быстрее ведём, тем тоньше линия — как у ручки.
      const speed = Math.hypot(p.x - l.x, p.y - l.y);
      ctx.lineWidth = Math.max(1.4, 3.4 - speed * 0.09);
      ctx.beginPath();
      ctx.moveTo(l.mx, l.my);
      ctx.quadraticCurveTo(l.x, l.y, mx, my);
      ctx.stroke();
      Object.assign(l, { x: p.x, y: p.y, mx, my });
    }
  }

  function up() {
    last.current = null;
  }

  function clear() {
    const c = canvas.current!;
    c.getContext('2d')!.clearRect(0, 0, W, H);
    setEmpty(true);
  }

  function save() {
    const c = canvas.current!;
    const ctx = c.getContext('2d')!;
    const { width, height } = c;
    const px = ctx.getImageData(0, 0, width, height).data;
    let x0 = width, y0 = height, x1 = -1, y1 = -1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (px[(y * width + x) * 4 + 3] > 16) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) return;
    const pad = 10;
    x0 = Math.max(0, x0 - pad);
    y0 = Math.max(0, y0 - pad);
    x1 = Math.min(width - 1, x1 + pad);
    y1 = Math.min(height - 1, y1 + pad);
    // Не крупнее 600×220: столько же примет сервер.
    const k = Math.min(1, W / (x1 - x0 + 1), H / (y1 - y0 + 1));
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round((x1 - x0 + 1) * k));
    out.height = Math.max(1, Math.round((y1 - y0 + 1) * k));
    out.getContext('2d')!.drawImage(c, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0, 0, out.width, out.height);
    onSave(out.toDataURL('image/png'));
    dialog.current?.close();
  }

  return (
    <dialog ref={dialog} className="dialog dialog--wide" aria-labelledby="sign-title" onClose={onClose}>
      <div className="dialog__head">
        <h2 className="h-card" id="sign-title">Ваша подпись</h2>
        <button type="button" className="icon-btn" aria-label="Закрыть" onClick={() => dialog.current?.close()}>
          <X size={18} />
        </button>
      </div>
      <div className="dialog__body">
        <p className="small muted">Распишитесь мышью или пальцем. Подпись хранится только в этом браузере, пока вы не внесёте документ в реестр.</p>
        <canvas
          ref={canvas}
          className="sign-pad"
          aria-label="Поле для подписи"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
        <div className="dialog__actions">
          <button type="button" className="btn btn--accent" onClick={save} disabled={empty}>
            Сохранить подпись
          </button>
          <button type="button" className="btn btn--ghost" onClick={clear} disabled={empty}>
            <Eraser size={18} /> Стереть
          </button>
        </div>
      </div>
    </dialog>
  );
}
