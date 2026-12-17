'use client';

import { AudioLines, Save } from 'lucide-react';
import { useActionState } from 'react';
import { saveTurnSettings } from '@/app/actions/admin';
import { keepValues } from '@/lib/form-client';

/** TURN-сервер для голосовых каналов: запасной путь звука, когда напрямую участники не соединяются. */
export function TurnForm({ urls, user, hasPass }: { urls: string; user: string; hasPass: boolean }) {
  const [state, action, pending] = useActionState(saveTurnSettings, undefined);
  return (
    <form onSubmit={keepValues(action)} className="panel panel--pad admin-sec">
      <h2 className="h-card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <AudioLines size={20} aria-hidden="true" /> Голос: TURN-сервер
      </h2>
      <p className="small muted">
        Голос в SHADER идёт напрямую между участниками. Если у кого-то мобильный интернет или провайдер прячет всех за одним
        адресом, напрямую соединиться не выйдет — тогда звук идёт через TURN-сервер. Бесплатный TURN дают, например,
        Metered (Open Relay) и Cloudflare: зарегистрируйтесь там и вставьте адреса, логин и пароль сюда. Пустые адреса — TURN выключен.
      </p>
      <label className="field">
        <span className="field__label">Адреса (через пробел или с новой строки)</span>
        <textarea className="input" name="urls" rows={3} defaultValue={urls} maxLength={800} placeholder={'turn:example.com:80\nturns:example.com:443?transport=tcp'} />
      </label>
      <label className="field">
        <span className="field__label">Логин</span>
        <input className="input" name="user" defaultValue={user} maxLength={200} autoComplete="off" />
      </label>
      <label className="field">
        <span className="field__label">Пароль{hasPass ? ' (сохранён — оставьте пустым, чтобы не менять)' : ''}</span>
        <input className="input" name="pass" type="password" maxLength={300} autoComplete="new-password" />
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
