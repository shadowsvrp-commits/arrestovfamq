'use client';

import { Expand, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/** Скрин дела с увеличением на весь экран. */
type Props = { src: string; caseNo: string; caption: string; eager?: boolean };

export function CaseShot({ src, caseNo, caption, eager = false }: Props) {
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  return (
    <>
      <button type="button" className="case__shot" onClick={() => setOpen(true)} aria-label={`Увеличить скрин дела № ${caseNo}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" loading={eager ? 'eager' : 'lazy'} decoding="async" />
        <span className="case__no">№ {caseNo}</span>
        <span className="case__zoom" aria-hidden="true"><Expand size={18} /></span>
      </button>
      {open && (
        <dialog
          ref={dialog}
          className="lightbox"
          aria-label={`Скрин дела № ${caseNo}`}
          onClose={() => setOpen(false)}
          onClick={(e) => { if (e.target === e.currentTarget) dialog.current?.close(); }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt={`Скрин дела № ${caseNo}`} />
          <div className="lightbox__bar">
            <p style={{ flex: 1, fontWeight: 800, minWidth: 0 }}>Дело № {caseNo} · {caption}</p>
            <button type="button" className="icon-btn" aria-label="Закрыть" onClick={() => dialog.current?.close()}>
              <X size={18} />
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}
