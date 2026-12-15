'use client';

import { MailX } from 'lucide-react';
import { useActionState } from 'react';
import { banEmail } from '@/app/actions/admin';
import { keepValues } from '@/lib/form-client';

/** Запретить почту заранее, даже если с ней ещё никто не регистрировался. */
export function BanEmailForm() {
  const [state, action, pending] = useActionState(banEmail, undefined);
  return (
    <form onSubmit={keepValues(action)} className="panel panel--pad admin-sec" aria-labelledby="banmail-title">
      <h2 id="banmail-title" className="h-card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <MailX size={20} aria-hidden="true" /> Запрет почты
      </h2>
      <p className="small muted">
        С этой почты нельзя будет зарегистрироваться. Точки и «+метки» в Gmail учитываются: n.a.m.e+1@gmail.com — это та же
        почта, что name@gmail.com. При блокировке аккаунта его почта запрещается сама.
      </p>
      <div className="form-grid">
        <label className="field">
          <span className="field__label">Почта</span>
          <input className="input" name="email" type="email" required maxLength={254} autoComplete="off" />
        </label>
        <label className="field">
          <span className="field__label">Причина</span>
          <input className="input" name="reason" maxLength={200} autoComplete="off" />
        </label>
      </div>
      <p role="status" className={state?.ok ? 'form-ok' : 'form-error'}>{state?.ok ?? state?.error ?? ''}</p>
      <div>
        <button type="submit" className="btn btn--ghost" disabled={pending}>
          <MailX size={17} /> Запретить
        </button>
      </div>
    </form>
  );
}
