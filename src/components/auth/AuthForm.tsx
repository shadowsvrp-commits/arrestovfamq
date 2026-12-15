'use client';

import { ArrowLeft, Eye, EyeOff, LogIn, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { login, register } from '@/app/actions/auth';
import { LogoMark } from '@/components/Logo';

/** addingTo — ник текущего аккаунта, если человек добавляет ещё один аккаунт на устройство. */
export function AuthForm({ next, addingTo }: { next: string; addingTo: string | null }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [loginState, loginAction, loginPending] = useActionState(login, undefined);
  const [regState, regAction, regPending] = useActionState(register, undefined);
  const [show, setShow] = useState(false);

  const isLogin = mode === 'login';
  const state = isLogin ? loginState : regState;
  const pending = isLogin ? loginPending : regPending;

  return (
    <div className="panel panel--pad">
      <form action={isLogin ? loginAction : regAction} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="auth__logo"><LogoMark size={112} /></div>
        <h1 className="h-page" style={{ textAlign: 'center' }}>
          {addingTo ? 'Ещё аккаунт' : isLogin ? 'Вход' : 'Регистрация'}
        </h1>
        {addingTo && (
          <p className="auth-note">
            <Users size={18} style={{ flex: 'none', marginTop: 1 }} aria-hidden="true" />
            <span>
              {addingTo} останется на этом устройстве — между аккаунтами можно переключаться в меню без пароля.
            </span>
          </p>
        )}
        <div className="tabs-auth" role="group" aria-label="Режим">
          <button type="button" aria-pressed={isLogin} onClick={() => setMode('login')}>Вход</button>
          <button type="button" aria-pressed={!isLogin} onClick={() => setMode('register')}>Регистрация</button>
        </div>
        <input type="hidden" name="next" value={next} />
        <label className="field">
          <span className="field__label">Ник</span>
          <input
            className="input"
            name="nick"
            autoComplete="username"
            autoCapitalize="off"
            spellCheck={false}
            required
            minLength={3}
            maxLength={24}
            pattern="[A-Za-z0-9_]{3,24}"
            placeholder="Name_Surname"
          />
        </label>
        <label className="field">
          <span className="field__label">Пароль</span>
          <div className="pass">
            <input
              className="input"
              name="password"
              type={show ? 'text' : 'password'}
              autoComplete={isLogin ? 'current-password' : 'new-password'}
              required
              minLength={isLogin ? 1 : 8}
              maxLength={128}
            />
            <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Скрыть пароль' : 'Показать пароль'}>
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </label>
        {!isLogin && <p className="small muted">Ник латиницей, как в игре. Пароль — от 8 символов.</p>}
        <p className="form-error" role="alert">{state?.error ?? ''}</p>
        <button type="submit" className="btn btn--accent btn--block" disabled={pending}>
          {isLogin ? <LogIn size={18} /> : <UserPlus size={18} />}
          {pending ? 'Секунду…' : isLogin ? 'Войти' : 'Создать аккаунт'}
        </button>
        {addingTo && (
          <Link href="/" className="btn btn--ghost btn--block">
            <ArrowLeft size={18} /> Назад к {addingTo}
          </Link>
        )}
      </form>
    </div>
  );
}
