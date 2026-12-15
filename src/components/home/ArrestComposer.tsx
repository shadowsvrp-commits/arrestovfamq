'use client';

import { CircleCheck, Gavel, ImagePlus, LoaderCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { SLOGAN } from '@/lib/config';
import { SERVERS } from '@/lib/servers';
import { SuspectCard } from './SuspectCard';

const MAX_BYTES = 4 * 1024 * 1024;
const SHRINK_OVER = 3.5 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Большие фото уменьшаем прямо в браузере, чтобы влезть в лимит. */
async function shrink(file: File): Promise<File> {
  if (file.size <= SHRINK_OVER) return file;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
  if (!blob) return file;
  return new File([blob], 'shot.jpg', { type: 'image/jpeg' });
}

const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} МБ` : `${Math.round(n / 1024)} КБ`);

export function ArrestComposer({ nextCaseNo }: { nextCaseNo: string }) {
  const router = useRouter();
  const [server, setServer] = useState('');
  const [staticId, setStaticId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [toast, setToast] = useState('');
  const [caseNo, setCaseNo] = useState(nextCaseNo);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => setCaseNo(nextCaseNo), [nextCaseNo]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  async function pick(f: File | undefined | null) {
    setError('');
    if (!f) return;
    if (!TYPES.includes(f.type)) return setError('Только картинки: JPG, PNG или WebP');
    let ready: File;
    try {
      ready = await shrink(f);
    } catch {
      return setError('Не получилось прочитать картинку');
    }
    if (ready.size > MAX_BYTES) return setError('Скрин больше 4 МБ');
    setFile(ready);
    setPreview(URL.createObjectURL(ready));
  }

  // Скрин можно вставить из буфера обмена (Ctrl+V) — удобно на ПК.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith('image/'));
      if (item) {
        e.preventDefault();
        void pick(item.getAsFile());
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!server) return setError('Выберите сервер');
    if (!/^\d{1,7}$/.test(staticId)) return setError('Статик — от 1 до 7 цифр');
    if (!file) return setError('Прикрепите скрин');

    const body = new FormData();
    body.set('server', server);
    body.set('static', staticId);
    body.set('shot', file);
    setBusy(true);
    try {
      const res = await fetch('/api/arrests', { method: 'POST', body });
      const data = (await res.json().catch(() => ({}))) as { error?: string; caseNo?: string; id?: number };
      if (!res.ok) return setError(data.error ?? 'Не удалось оформить дело');
      setToast(`Дело № ${data.caseNo} оформлено`);
      setStaticId('');
      setFile(null);
      setPreview(null);
      if (fileInput.current) fileInput.current.value = '';
      if (data.id) setCaseNo(String(data.id + 1).padStart(4, '0'));
      router.refresh();
    } catch {
      setError('Нет связи с сервером');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel composer" aria-labelledby="arrest-title">
      <div className="hazard" aria-hidden="true" />
      <div className="composer__body">
        <div className="composer__card">
          <SuspectCard caseNo={caseNo} server={server} staticId={staticId} photoUrl={preview} />
        </div>
        <form className="composer__form" onSubmit={submit} noValidate>
          <h2 id="arrest-title" className="composer__slogan">
            {SLOGAN[0]}
            <span>{SLOGAN[1]}</span>
          </h2>
          <div className="row-2">
            <label className="field">
              <span className="field__label">Сервер</span>
              <select className="select" value={server} onChange={(e) => setServer(e.target.value)} required>
                <option value="">Выберите сервер</option>
                {SERVERS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field__label">Статик</span>
              <input
                className="input input--big mono"
                inputMode="numeric"
                autoComplete="off"
                placeholder="1234567"
                maxLength={7}
                value={staticId}
                onChange={(e) => setStaticId(e.target.value.replace(/\D/g, '').slice(0, 7))}
                required
              />
            </label>
          </div>
          <div className="field">
            <span className="field__label" id="shot-label">Скрин</span>
            <label
              className="dropzone"
              data-drag={drag}
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); void pick(e.dataTransfer.files[0]); }}
            >
              <span className="dropzone__icon"><ImagePlus size={20} /></span>
              <span className="dropzone__text">
                {file ? `${file.name} · ${kb(file.size)}` : 'Выберите, перетащите или вставьте скрин'}
                <span className="small muted" style={{ display: 'block', fontWeight: 600 }}>JPG, PNG, WebP · до 4 МБ</span>
              </span>
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-labelledby="shot-label"
                onChange={(e) => void pick(e.target.files?.[0])}
              />
            </label>
          </div>
          <p className="form-error" role="alert">{error}</p>
          <button type="submit" className="btn btn--accent btn--block" disabled={busy}>
            {busy ? <LoaderCircle size={18} className="spin" /> : <Gavel size={18} />}
            {busy ? 'Оформляем…' : 'Оформить арест'}
          </button>
        </form>
      </div>
      {toast && (
        <div className="toast" role="status">
          <CircleCheck size={18} /> {toast}
        </div>
      )}
    </section>
  );
}
