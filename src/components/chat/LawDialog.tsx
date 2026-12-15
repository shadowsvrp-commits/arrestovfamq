'use client';

import { Check, Copy, ExternalLink, Scale, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { lawHref } from '@/lib/chat';

type Art = { code: string; num: string; title: string; chapter: string; body: string; docName: string; viewServer: string };

/** Окно со статьёй: в чате нажали на «УК 12.8» — текст статьи прямо поверх чата. */
export function LawDialog({ code, num, onClose }: { code: string; num: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [art, setArt] = useState<Art | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    ref.current?.showModal();
    const ctl = new AbortController();
    fetch(`/api/laws/article?code=${encodeURIComponent(code)}&num=${encodeURIComponent(num)}`, { signal: ctl.signal })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (r.ok) setArt(j as Art);
        else setError((j as { error?: string }).error ?? 'Не удалось открыть статью');
      })
      .catch((e) => e?.name !== 'AbortError' && setError('Нет связи. Попробуйте ещё раз.'));
    return () => ctl.abort();
  }, [code, num]);

  async function copy() {
    if (!art) return;
    try {
      await navigator.clipboard.writeText(`${art.code} ${/^\d/.test(art.num) ? 'ст. ' : ''}${art.num}${art.title ? ` — ${art.title}` : ''}\n${art.body}`.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  }

  return (
    <dialog ref={ref} className="dialog dialog--wide law-dialog" aria-labelledby="law-dialog-title" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="dialog__head">
        <h2 className="h-card law-dialog__title" id="law-dialog-title">
          <Scale size={18} aria-hidden="true" /> {code} {num}
        </h2>
        <button type="button" className="icon-btn" aria-label="Закрыть" onClick={() => ref.current?.close()}>
          <X size={18} />
        </button>
      </div>
      <div className="dialog__body">
        {!art && !error && <p className="muted">Открываю статью…</p>}
        {error && <p className="form-error">{error}</p>}
        {art && (
          <>
            {art.title && <p className="law-dialog__name">{art.title}</p>}
            <div className="law-dialog__text">
              {art.body.split('\n').map((line, i) => (
                <p key={i} className={/^(наказание|санкция|меры наказания)\s*:/i.test(line) ? 'law__pen' : undefined}>
                  {line}
                </p>
              ))}
            </div>
            <p className="small muted">
              {art.docName} · {art.viewServer}
            </p>
            <div className="dialog__actions">
              <button type="button" className="btn btn--accent btn--sm" onClick={copy}>
                {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Скопировано' : 'Копировать'}
              </button>
              <Link href={lawHref(art.code, art.num)} className="btn btn--ghost btn--sm">
                <ExternalLink size={16} /> Открыть в законах
              </Link>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
