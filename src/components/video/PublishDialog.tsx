'use client';

import { Plus, X } from 'lucide-react';
import { useActionState, useEffect, useRef, useState } from 'react';
import { publishVideo } from '@/app/actions/video';
import { keepValues } from '@/lib/form-client';

export function PublishDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [session, setSession] = useState(0);
  const close = () => dialog.current?.close();

  return (
    <>
      <button
        type="button"
        className="btn btn--accent"
        onClick={() => {
          setSession((n) => n + 1);
          dialog.current?.showModal();
        }}
      >
        <Plus size={18} /> Опубликовать
      </button>
      <dialog ref={dialog} className="dialog" aria-labelledby="publish-title">
        <div className="dialog__head">
          <h2 id="publish-title" className="h-card">Новый ролик</h2>
          <button type="button" className="icon-btn" aria-label="Закрыть" onClick={close}>
            <X size={18} />
          </button>
        </div>
        <PublishForm key={session} onDone={close} />
      </dialog>
    </>
  );
}

function PublishForm({ onDone }: { onDone: () => void }) {
  const [state, action, pending] = useActionState(publishVideo, undefined);

  useEffect(() => {
    if (!state?.ok) return;
    const t = setTimeout(onDone, 900);
    return () => clearTimeout(t);
  }, [state, onDone]);

  return (
    <form onSubmit={keepValues(action)} className="dialog__body">
      <label className="field">
        <span className="field__label">Название</span>
        <input className="input" name="title" required maxLength={80} autoComplete="off" />
      </label>
      <label className="field">
        <span className="field__label">Ссылка YouTube или TikTok</span>
        <input className="input" name="url" type="url" required maxLength={300} placeholder="https://" inputMode="url" autoComplete="off" />
      </label>
      <label className="field">
        <span className="field__label">Формат</span>
        <select className="select" name="kind" defaultValue="auto">
          <option value="auto">Определить по ссылке</option>
          <option value="short">Шортс</option>
          <option value="video">Видео</option>
        </select>
      </label>
      <p role="status" className={state?.ok ? 'form-ok' : 'form-error'}>{state?.ok ?? state?.error ?? ''}</p>
      <button type="submit" className="btn btn--accent btn--block" disabled={pending}>
        {pending ? 'Публикуем…' : 'Опубликовать'}
      </button>
    </form>
  );
}
