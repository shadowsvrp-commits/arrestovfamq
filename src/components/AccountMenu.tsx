'use client';

import { Eye, EyeOff, KeyRound, LogOut, X } from 'lucide-react';
import { useActionState, useEffect, useRef, useState } from 'react';
import { changePassword, logout } from '@/app/actions/auth';
import type { Role } from '@/lib/roles';
import { Avatar } from './Avatar';
import { RolePill } from './RolePill';

type Props = { nick: string; role: Role; level: number | null; variant: 'card' | 'compact' };

export function AccountMenu({ nick, role, level, variant }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'menu' | 'password'>('menu');
  const open = (m: 'menu' | 'password') => {
    setMode(m);
    dialog.current?.showModal();
  };

  return (
    <>
      {variant === 'card' ? (
        <div className="me-card">
          <div className="me-card__top">
            <Avatar nick={nick} role={role} size={42} />
            <div style={{ minWidth: 0 }}>
              <p className="me-card__name">{nick}</p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                <RolePill role={role} />
                {level !== null && <span className="small muted" style={{ fontWeight: 800 }}>ур. {level}</span>}
              </div>
            </div>
          </div>
          <div className="me-card__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => open('password')}>
              <KeyRound size={16} /> Пароль
            </button>
            <form action={logout}>
              <button type="submit" className="btn btn--ghost btn--sm btn--block">
                <LogOut size={16} /> Выйти
              </button>
            </form>
          </div>
        </div>
      ) : (
        <button type="button" className="icon-btn" style={{ padding: 0, border: 0, background: 'none' }} aria-label="Аккаунт" onClick={() => open('menu')}>
          <Avatar nick={nick} role={role} size={40} />
        </button>
      )}

      <dialog ref={dialog} className="dialog" aria-label="Аккаунт" onClose={() => setMode('menu')}>
        <div className="dialog__head">
          <h2 className="h-card">{mode === 'password' ? 'Смена пароля' : 'Аккаунт'}</h2>
          <button type="button" className="icon-btn" aria-label="Закрыть" onClick={() => dialog.current?.close()}>
            <X size={18} />
          </button>
        </div>
        <div className="dialog__body">
          {mode === 'menu' ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Avatar nick={nick} role={role} size={52} />
                <div>
                  <p style={{ fontWeight: 800, fontSize: 18 }}>{nick}</p>
                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }}>
                    <RolePill role={role} />
                    {level !== null && <span className="small muted" style={{ fontWeight: 800 }}>ур. {level}</span>}
                  </div>
                </div>
              </div>
              <button type="button" className="btn btn--ghost btn--block" onClick={() => setMode('password')}>
                <KeyRound size={18} /> Сменить пароль
              </button>
              <form action={logout}>
                <button type="submit" className="btn btn--danger btn--block">
                  <LogOut size={18} /> Выйти
                </button>
              </form>
            </>
          ) : (
            <PasswordForm onDone={() => dialog.current?.close()} />
          )}
        </div>
      </dialog>
    </>
  );
}

function PasswordForm({ onDone }: { onDone: () => void }) {
  const [state, action, pending] = useActionState(changePassword, undefined);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (state?.ok) {
      const t = setTimeout(onDone, 1800);
      return () => clearTimeout(t);
    }
  }, [state, onDone]);
  return (
    <form action={action} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <label className="field">
        <span className="field__label">Текущий пароль</span>
        <input className="input" name="current" type={show ? 'text' : 'password'} autoComplete="current-password" required maxLength={128} />
      </label>
      <label className="field">
        <span className="field__label">Новый пароль</span>
        <div className="pass">
          <input className="input" name="next" type={show ? 'text' : 'password'} autoComplete="new-password" required minLength={8} maxLength={128} />
          <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Скрыть пароли' : 'Показать пароли'}>
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
      </label>
      <p role="status" className={state?.ok ? 'form-ok' : 'form-error'}>{state?.ok ?? state?.error ?? ''}</p>
      <button type="submit" className="btn btn--accent btn--block" disabled={pending}>
        {pending ? 'Сохраняем…' : 'Сохранить'}
      </button>
    </form>
  );
}
