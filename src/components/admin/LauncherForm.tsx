'use client';

import { MonitorDown, Save } from 'lucide-react';
import { useActionState } from 'react';
import { saveLauncherUrl } from '@/app/actions/admin';
import { keepValues } from '@/lib/form-client';

export function LauncherForm({ url }: { url: string }) {
  const [state, action, pending] = useActionState(saveLauncherUrl, undefined);
  return (
    <form onSubmit={keepValues(action)} className="panel panel--pad admin-sec">
      <h2 className="h-card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <MonitorDown size={20} aria-hidden="true" /> Лаунчер для ПК
      </h2>
      <p className="small muted">
        Загрузите установщик <b>Arrestov-Setup.exe</b> туда, откуда его можно скачать по ссылке (GitHub Releases,
        Google Диск, Яндекс Диск), и вставьте ссылку сюда. У всех на сайте появится кнопка «Скачать лаунчер».
        Пустое поле — кнопка скрыта.
      </p>
      <label className="field">
        <span className="field__label">Ссылка на установщик</span>
        <input className="input" name="url" type="url" inputMode="url" defaultValue={url} maxLength={500} placeholder="https://…" />
      </label>
      <p role="status" className={state?.ok ? 'form-ok' : 'form-error'}>{state?.ok ?? state?.error ?? ''}</p>
      <div>
        <button type="submit" className="btn btn--accent" disabled={pending}>
          <Save size={18} /> Сохранить
        </button>
      </div>
    </form>
  );
}
