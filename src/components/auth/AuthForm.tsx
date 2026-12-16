'use client';

import { ArrowLeft, Eye, EyeOff, LogIn, MailCheck, ShieldCheck, UserPlus, Users } from 'lucide-react';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { login, register } from '@/app/actions/auth';
import { BatMark } from '@/components/shader/Bat';
import { PasswordMeter } from '@/components/PasswordMeter';
import { keepValues } from '@/lib/form-client';

/** addingTo — ник текущего аккаунта, если человек добавляет ещё один аккаунт на устройство. */
export function AuthForm({ next, addingTo, initialMode = 'login' }: { next: string; addingTo: string | null; initialMode?: 'login' | 'register' }) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [loginState, loginAction, loginPending] = useActionState(login, undefined);
  const [regState, regAction, regPending] = useActionState(register, undefined);
  const [show, setShow] = useState(false);
  const [nick, setNick] = useState('');
  const [pw, setPw] = useState('');
  const [backup, setBackup] = useState(false);

  const isLogin = mode === 'login';
  const state = isLogin ? loginState : regState;
  const pending = isLogin ? loginPending : regPending;
  const [edit, setEdit] = useState(0);
  const codeStep = !isLogin && regState?.step === 'code' && regState.token && edit < 1;
  const mfaStep = isLogin && loginState?.step === 'mfa' && loginState.token && edit < 1;

  if (mfaStep) {
    return (
      <div className="panel panel--pad">
        <form onSubmit={keepValues(loginAction)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="auth__logo"><ShieldCheck size={64} strokeWidth={1.6} aria-hidden="true" /></div>
          <h1 className="h-page" style={{ textAlign: 'center' }}>Второй шаг</h1>
          <p className="auth-note">
            <span>
              {backup
                ? 'Введите один из резервных кодов, которые вы сохранили при включении защиты. Каждый код срабатывает один раз.'
                : 'Откройте приложение-аутентификатор и введите 6 цифр для SHADER.'}
            </span>
          </p>
          <input type="hidden" name="step" value="mfa" />
          <input type="hidden" name="token" value={loginState.token} />
          <label className="field">
            <span className="field__label">{backup ? 'Резервный код' : 'Код из приложения'}</span>
            <input
              key={backup ? 'b' : 't'}
              className="input input--big"
              name="code"
              inputMode={backup ? 'text' : 'numeric'}
              autoComplete="one-time-code"
              autoCapitalize="off"
              spellCheck={false}
              maxLength={backup ? 10 : 7}
              required
              autoFocus
              placeholder={backup ? 'abcd-2345' : '000000'}
            />
          </label>
          <p className="form-error" role="alert">{loginState.error ?? ''}</p>
          <button type="submit" className="btn btn--accent btn--block" disabled={loginPending}>
            <LogIn size={18} /> {loginPending ? 'Проверяем…' : 'Войти'}
          </button>
          <button type="button" className="link-btn" onClick={() => setBackup((b) => !b)}>
            {backup ? 'Ввести код из приложения' : 'Нет доступа к приложению? Резервный код'}
          </button>
          <button type="button" className="link-btn" onClick={() => setEdit((n) => n + 1)}>
            Войти заново
          </button>
        </form>
      </div>
    );
  }

  if (codeStep) {
    return (
      <div className="panel panel--pad">
        <form onSubmit={keepValues(regAction)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="auth__logo"><MailCheck size={64} strokeWidth={1.6} aria-hidden="true" /></div>
          <h1 className="h-page" style={{ textAlign: 'center' }}>Код из письма</h1>
          <p className="auth-note">
            <span>
              Отправили 6 цифр на <b>{regState.email}</b>. Письмо может прийти через минуту; проверьте «Спам».
            </span>
          </p>
          <input type="hidden" name="step" value="code" />
          <input type="hidden" name="token" value={regState.token} />
          <input type="hidden" name="email" value={regState.email} />
          <label className="field">
            <span className="field__label">Код</span>
            <input
              className="input input--big"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]{6,7}"
              maxLength={7}
              required
              autoFocus
              placeholder="000000"
            />
          </label>
          <p className="form-error" role="alert">{regState.error ?? ''}</p>
          <button type="submit" className="btn btn--accent btn--block" disabled={regPending}>
            <UserPlus size={18} /> {regPending ? 'Секунду…' : 'Подтвердить'}
          </button>
          <button type="button" className="link-btn" onClick={() => setEdit((n) => n + 1)}>
            Изменить ник или почту / отправить код заново
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="panel panel--pad">
      <form
        onSubmit={keepValues((fd) => {
          setEdit(0);
          (isLogin ? loginAction : regAction)(fd);
        })}
        style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <div className="auth__logo"><BatMark size={112} /></div>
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
            onChange={(e) => setNick(e.target.value)}
          />
        </label>
        {!isLogin && (
          <label className="field">
            <span className="field__label">Почта</span>
            <input
              className="input"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="off"
              spellCheck={false}
              required
              maxLength={254}
              placeholder="name@gmail.com"
            />
          </label>
        )}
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
              onChange={(e) => setPw(e.target.value)}
            />
            <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Скрыть пароль' : 'Показать пароль'}>
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </label>
        {!isLogin && <PasswordMeter value={pw} nick={nick} />}
        {!isLogin && (
          <p className="small muted">
            Ник латиницей, как в игре. Пароль — от 8 символов. На одну почту — один аккаунт: на неё придёт код.
          </p>
        )}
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
