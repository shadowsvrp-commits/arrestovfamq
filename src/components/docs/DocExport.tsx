'use client';

import { Check, Download, ImageIcon, Printer } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { docFonts } from '@/lib/doc-fonts';
import { Paper, type PaperProps } from './Paper';

export type PaperData = Omit<PaperProps, 'uid' | 'holes'>;
type Job = 'file' | 'copy' | 'print';

/** Ширина листа при выгрузке: как A4 на экране. Картинка выходит вдвое крупнее (1640 px).
 *  Файл — JPG: «бумага» с зерном в PNG весит 5 МБ, в JPG — около 600 КБ. В буфер обмена браузеры берут только PNG. */
const SHEET_WIDTH = 820;

const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'document';

/** Кнопки «Скачать картинку», «Копировать картинку», «Печать / PDF». Лист для выгрузки рисуется отдельно, без подсветки пропусков. */
export function DocExport({ paper, filename }: { paper: PaperData; filename: string }) {
  const [job, setJob] = useState<Job | null>(null);
  const [done, setDone] = useState<Job | null>(null);
  const [error, setError] = useState('');
  const stage = useRef<HTMLDivElement>(null);
  const blobWaiter = useRef<{ resolve: (b: Blob) => void; reject: (e: unknown) => void } | null>(null);

  useEffect(() => {
    if (!job) return;
    let alive = true;
    (async () => {
      try {
        await document.fonts.ready;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        // Снимаем обёртку: у корня библиотека убирает position, а штампы держатся за лист.
        const target = stage.current?.querySelector<HTMLElement>('.doc-frame');
        if (!target) throw new Error('no sheet');
        if (job === 'print') {
          document.body.classList.add('printing-doc');
          window.print();
          document.body.classList.remove('printing-doc');
        } else {
          const { domToBlob } = await import('modern-screenshot');
          const file = job === 'file';
          const blob = await domToBlob(target, { scale: 2, type: file ? 'image/jpeg' : 'image/png', quality: 0.92, backgroundColor: '#f8f5ec', timeout: 15000 });
          if (file) {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `${safeName(filename)}.jpg`;
            document.body.append(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 4000);
          } else {
            blobWaiter.current?.resolve(blob);
          }
        }
        if (alive) {
          setDone(job);
          setTimeout(() => setDone(null), 1800);
        }
      } catch (e) {
        blobWaiter.current?.reject(e);
        if (alive) setError('Не получилось. Попробуйте ещё раз.');
      } finally {
        blobWaiter.current = null;
        if (alive) setJob(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [job, filename]);

  function start(j: Job) {
    if (job) return;
    setError('');
    if (j === 'copy') {
      // Буфер обмена ждёт картинку как обещание: так браузер не теряет «нажатие пользователя».
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        setError('Браузер не умеет копировать картинки — скачайте PNG.');
        return;
      }
      const blob = new Promise<Blob>((resolve, reject) => (blobWaiter.current = { resolve, reject }));
      navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).catch(() => setError('Не удалось скопировать — скачайте PNG.'));
    }
    setJob(j);
  }

  return (
    <>
      <div className="doc-export">
        <button type="button" className="btn btn--accent" onClick={() => start('file')} disabled={!!job} aria-busy={job === 'file'}>
          {done === 'file' ? <Check size={18} /> : <Download size={18} />} {job === 'file' ? 'Готовлю…' : 'Скачать картинку'}
        </button>
        <button type="button" className="btn btn--outline" onClick={() => start('copy')} disabled={!!job} aria-busy={job === 'copy'}>
          {done === 'copy' ? <Check size={18} /> : <ImageIcon size={18} />} {done === 'copy' ? 'Скопировано' : 'Копировать картинку'}
        </button>
        <button type="button" className="btn btn--outline" onClick={() => start('print')} disabled={!!job}>
          <Printer size={18} /> Печать / PDF
        </button>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {job &&
        createPortal(
          <div className={`doc-stage ${docFonts}`} ref={stage} style={{ width: job === 'print' ? undefined : SHEET_WIDTH }} aria-hidden="true">
            <Paper {...paper} uid="exp" holes="blank" />
          </div>,
          document.body,
        )}
    </>
  );
}
