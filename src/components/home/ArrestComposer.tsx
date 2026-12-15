'use client';

import { CircleCheck, ClipboardPaste, Gavel, ImagePlus, LoaderCircle, RefreshCw, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SERVERS } from '@/lib/servers';

const MAX_BYTES = 4 * 1024 * 1024;
const SHRINK_OVER = 3.5 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Готовим картинку к отправке. JPG/PNG/WebP до 3,5 МБ уходят как есть.
 * Всё остальное, что умеет открыть браузер (фото с iPhone, GIF, BMP…), и слишком большие файлы
 * перерисовываем в JPEG. Сервер всё равно проверит и пересохранит файл сам.
 */
async function prepare(file: File): Promise<File> {
  if (TYPES.includes(file.type) && file.size <= SHRINK_OVER) return file;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.86));
  if (!blob) throw new Error('encode');
  return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
}

export function ArrestComposer({ nextCaseNo }: { nextCaseNo: string }) {
  const router = useRouter();
  const [suspect, setSuspect] = useState('');
  const [reason, setReason] = useState('');
  const [server, setServer] = useState('');
  const [staticId, setStaticId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [drag, setDrag] = useState(false);
  const [toast, setToast] = useState('');
  const [caseNo, setCaseNo] = useState(nextCaseNo);
  const [canPaste, setCanPaste] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => setCaseNo(nextCaseNo), [nextCaseNo]);
  useEffect(() => setCanPaste(typeof navigator.clipboard?.read === 'function'), []);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const pick = useCallback(async (f: File | undefined | null) => {
    setError('');
    if (!f) return;
    if (!f.type.startsWith('image/')) return setError('Нужна картинка: фото персонажа или скрин');
    setReading(true);
    let ready: File;
    try {
      ready = await prepare(f);
    } catch {
      setReading(false);
      return setError('Не получилось открыть картинку. Попробуйте JPG или PNG');
    }
    setReading(false);
    if (ready.size > MAX_BYTES) return setError('Картинка больше 4 МБ');
    setFile(ready);
    setPreview(URL.createObjectURL(ready));
  }, []);

  function clearPhoto() {
    setFile(null);
    setPreview(null);
    if (fileInput.current) fileInput.current.value = '';
  }

  // Ctrl+V в любом месте страницы вставляет скрин из буфера обмена.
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
  }, [pick]);

  async function pasteFromClipboard() {
    setError('');
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (type) {
          const blob = await item.getType(type);
          return void pick(new File([blob], 'clipboard', { type }));
        }
      }
      setError('В буфере нет картинки. Скопируйте скрин и нажмите ещё раз');
    } catch {
      setError('Нет доступа к буферу. Нажмите Ctrl+V или выберите файл');
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!file) return setError('Загрузите фото персонажа или скрин');
    if (suspect.trim().length < 2) return setError('Укажите, кого задержали');
    if (reason.trim().length < 2) return setError('Напишите, как и за что');
    if (!server) return setError('Выберите сервер');
    if (!/^\d{1,7}$/.test(staticId)) return setError('Статик — от 1 до 7 цифр');

    const body = new FormData();
    body.set('suspect', suspect);
    body.set('reason', reason);
    body.set('server', server);
    body.set('static', staticId);
    body.set('shot', file);
    setBusy(true);
    try {
      const res = await fetch('/api/arrests', { method: 'POST', body });
      const data = (await res.json().catch(() => ({}))) as { error?: string; caseNo?: string; id?: number };
      if (!res.ok) return setError(data.error ?? 'Не удалось оформить дело');
      setToast(`Дело № ${data.caseNo} оформлено`);
      setSuspect('');
      setReason('');
      setStaticId('');
      clearPhoto();
      if (data.id) setCaseNo(String(data.id + 1).padStart(4, '0'));
      router.refresh();
    } catch {
      setError('Нет связи с сервером');
    } finally {
      setBusy(false);
    }
  }

  const name = suspect.trim();
  const how = reason.trim();

  return (
    <section className="panel composer" aria-labelledby="arrest-title">
      <div className="hazard" aria-hidden="true" />
      <header className="composer__head">
        <h2 id="arrest-title" className="h-sec">Новое дело</h2>
        <span className="case-chip">№ {caseNo}</span>
      </header>
      <form className="composer__body" onSubmit={submit} noValidate>
        {/* Фото и «кого и как» — в одной карточке. Она же превью будущего дела. */}
        <div
          className="shot-slot"
          data-drag={drag}
          data-filled={!!preview}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); void pick(e.dataTransfer.files[0]); }}
        >
          <input
            ref={fileInput}
            id="shot-input"
            className="sr-only"
            type="file"
            accept="image/*"
            onChange={(e) => void pick(e.target.files?.[0])}
          />
          {preview ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="Фото задержанного персонажа" />
              <span className="case__no">№ {caseNo}</span>
              <div className="shot-slot__tools">
                <label htmlFor="shot-input" className="icon-btn icon-btn--glass" title="Заменить фото">
                  <RefreshCw size={18} />
                  <span className="sr-only">Заменить фото</span>
                </label>
                <button type="button" className="icon-btn icon-btn--glass" onClick={clearPhoto} title="Убрать фото">
                  <Trash2 size={18} />
                  <span className="sr-only">Убрать фото</span>
                </button>
              </div>
              <div className="shot-slot__caption" aria-live="polite">
                <span className="stamp">ЗАДЕРЖАН</span>
                <p className="shot-slot__who">{name || 'Кого задержали?'}</p>
                {how && <p className="shot-slot__how">{how}</p>}
                <p className="shot-slot__meta">
                  {server || 'Сервер'} · статик {staticId || '—'}
                </p>
              </div>
            </>
          ) : (
            <label htmlFor="shot-input" className="shot-slot__empty">
              <span className="shot-slot__icon">
                {reading ? <LoaderCircle size={30} className="spin" /> : <ImagePlus size={30} />}
              </span>
              <span className="shot-slot__title">Загрузите фото персонажа</span>
              <span className="shot-slot__hint only-fine">или скрин задержания — нажмите, перетащите сюда или Ctrl+V</span>
              <span className="shot-slot__hint only-coarse">или скрин задержания — нажмите, чтобы выбрать из галереи</span>
            </label>
          )}
          {canPaste && !preview && (
            <button type="button" className="btn btn--ghost btn--sm shot-slot__paste" onClick={pasteFromClipboard}>
              <ClipboardPaste size={16} /> Вставить из буфера
            </button>
          )}
        </div>

        <div className="composer__fields">
          <label className="field">
            <span className="field__label">Кого задержали</span>
            <input
              className="input input--big"
              placeholder="Имя_Фамилия"
              autoComplete="off"
              maxLength={40}
              value={suspect}
              onChange={(e) => setSuspect(e.target.value)}
              required
            />
          </label>
          <label className="field">
            <span className="field__label">
              Как и за что <span className="field__count">{reason.length}/200</span>
            </span>
            <textarea
              className="input textarea"
              rows={3}
              maxLength={200}
              placeholder="Например: ушёл от погони, стрелял по патрулю"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          </label>
          <div className="row-2">
            <label className="field">
              <span className="field__label">Сервер</span>
              <select className="select" value={server} onChange={(e) => setServer(e.target.value)} required>
                <option value="">Выберите</option>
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
          <p className="form-error" role="alert">{error}</p>
          <button type="submit" className="btn btn--accent btn--block" disabled={busy || reading}>
            {busy ? <LoaderCircle size={18} className="spin" /> : <Gavel size={18} />}
            {busy ? 'Оформляем…' : 'Оформить арест'}
          </button>
        </div>
      </form>
      {toast && (
        <div className="toast" role="status">
          <CircleCheck size={18} /> {toast}
        </div>
      )}
    </section>
  );
}
