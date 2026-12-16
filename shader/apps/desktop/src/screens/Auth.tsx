import { startAuthentication } from '@simplewebauthn/browser';
import { ArrowLeft, AtSign, Fingerprint, KeyRound, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { ApiError, deviceToken, post, saveSession } from '../lib/api';
import { SITE_URL } from '../lib/platform';
import type { CodeStart, LoginResult, Me } from '../lib/types';
import { Bat3D, Wordmark } from '../ui/brand';
import { Button, CodeInput, Field, toast } from '../ui/kit';

type Step =
  | { s: 'login' }
  | { s: 'register' }
  | { s: 'signup-code'; ticket: string; sentTo: string | null }
  | { s: 'device'; ticket: string; sentTo: string | null }
  | { s: 'mfa'; ticket: string }
  | { s: 'forgot' }
  | { s: 'forgot-code'; ticket: string; sentTo: string | null };

const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Не получилось. Попробуйте ещё раз.');

/** Оценка пароля для подсказки (сервер всё равно проверит сам). */
function strength(p: string) {
  let s = 0;
  if (p.length >= 8) s++;
  if (p.length >= 12) s++;
  if (/[a-zа-я]/.test(p) && /[A-ZА-Я]/.test(p)) s++;
  if (/\d/.test(p)) s++;
  if (/[^A-Za-zА-Яа-я0-9]/.test(p)) s++;
  return Math.min(4, s);
}
const STRENGTH = ['Слишком простой', 'Слабый', 'Неплохой', 'Хороший', 'Отличный'];

export function Auth({ onDone }: { onDone: (me: Me) => void }) {
  const [step, setStep] = useState<Step>({ s: 'login' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = (s: Step) => {
    setError('');
    setStep(s);
  };

  async function finish(r: LoginResult) {
    if (r.step === 'done') {
      await saveSession(r.token, r.deviceToken);
      onDone(r.me);
    } else if (r.step === 'mfa') go({ s: 'mfa', ticket: r.ticket });
    else go({ s: 'device', ticket: r.ticket, sentTo: r.sentTo });
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <aside className="auth__art" aria-hidden="true">
        <div className="auth__art-glow" />
        <Bat3D width={460} />
        <Wordmark className="auth__word" />
        <p>Общайся. Играй. Создавай.</p>
      </aside>
      <main className="auth__panel">
        <div className="auth__card">
          {step.s === 'login' && <Login busy={busy} error={error} run={run} finish={finish} go={go} />}
          {step.s === 'register' && <Register busy={busy} error={error} run={run} go={go} />}
          {(step.s === 'signup-code' || step.s === 'device' || step.s === 'forgot-code') && (
            <CodeStep key={step.ticket} step={step} busy={busy} error={error} run={run} finish={finish} go={go} />
          )}
          {step.s === 'mfa' && <Mfa ticket={step.ticket} busy={busy} error={error} run={run} finish={finish} go={go} />}
          {step.s === 'forgot' && <Forgot busy={busy} error={error} run={run} go={go} />}
        </div>
        <p className="auth__legal">
          Продолжая, вы принимаете <a href={`${SITE_URL}/terms.html`} target="_blank" rel="noreferrer">пользовательское соглашение</a> и{' '}
          <a href={`${SITE_URL}/privacy.html`} target="_blank" rel="noreferrer">политику конфиденциальности</a>.
        </p>
      </main>
    </div>
  );
}

type Common = { busy: boolean; error: string; run: (fn: () => Promise<void>) => Promise<void>; go: (s: Step) => void };

function Head({ title, sub, back }: { title: string; sub?: ReactNode; back?: () => void }) {
  return (
    <div className="auth__head">
      {back && (
        <button type="button" className="auth__back" onClick={back}>
          <ArrowLeft size={16} /> Назад
        </button>
      )}
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
    </div>
  );
}

function Login({ busy, error, run, finish, go }: Common & { finish: (r: LoginResult) => Promise<void> }) {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => finish(await post<LoginResult>('/auth/login', { login, password, deviceToken: await deviceToken() })));
  };
  const passkey = () =>
    run(async () => {
      const { ticket, options } = await post<{ ticket: string; options: Parameters<typeof startAuthentication>[0]['optionsJSON'] }>('/auth/passkey/options');
      let response;
      try {
        response = await startAuthentication({ optionsJSON: options });
      } catch {
        throw new ApiError(0, 'cancelled', 'Вход ключом отменён или недоступен на этом устройстве');
      }
      await finish(await post<LoginResult>('/auth/passkey/verify', { ticket, response, deviceToken: await deviceToken() }));
    });
  return (
    <form onSubmit={submit} className="auth__form" noValidate>
      <Head title="С возвращением" sub="Войдите, чтобы продолжить" />
      <Field label="Почта, телефон или имя пользователя" icon={<Mail size={17} />} autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} required autoFocus />
      <Field label="Пароль" type="password" icon={<Lock size={17} />} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
      <button type="button" className="link auth__forgot" onClick={() => go({ s: 'forgot' })}>
        Забыли пароль?
      </button>
      {error && <p className="form-error" role="alert">{error}</p>}
      <Button type="submit" busy={busy} disabled={!login || !password}>
        Войти
      </Button>
      <div className="auth__or"><span>или</span></div>
      <Button type="button" variant="ghost" onClick={passkey} disabled={busy}>
        <Fingerprint size={18} /> Войти с ключом доступа
      </Button>
      <p className="auth__switch">
        Нет аккаунта? <button type="button" className="link" onClick={() => go({ s: 'register' })}>Регистрация</button>
      </p>
    </form>
  );
}

function Register({ busy, error, run, go }: Common) {
  const [f, setF] = useState({ username: '', displayName: '', contact: '', password: '' });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const st = strength(f.password);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await post<CodeStart>('/auth/register', { ...f, displayName: f.displayName || f.username });
      go({ s: 'signup-code', ticket: r.ticket, sentTo: r.sentTo });
    });
  };
  return (
    <form onSubmit={submit} className="auth__form" noValidate>
      <Head title="Создать аккаунт" sub="Пара шагов — и вы в SHADER" back={() => go({ s: 'login' })} />
      <Field label="Имя пользователя" hint="Латиница, цифры, «_» и «.». По нему вас найдут друзья." icon={<AtSign size={17} />} autoComplete="username" value={f.username} onChange={set('username')} maxLength={32} required autoFocus />
      <Field label="Отображаемое имя" hint="Как вас видят другие. Можно по-русски и с эмодзи." icon={<User size={17} />} value={f.displayName} onChange={set('displayName')} maxLength={32} />
      <Field label="Почта или телефон" hint="Пришлём код подтверждения. Второй способ связи добавите потом." icon={<Mail size={17} />} autoComplete="email" value={f.contact} onChange={set('contact')} required />
      <Field label="Пароль" type="password" icon={<Lock size={17} />} autoComplete="new-password" value={f.password} onChange={set('password')} required />
      {f.password && (
        <div className="meter" data-level={st} aria-label={`Надёжность пароля: ${STRENGTH[st]}`}>
          <span /><span /><span /><span />
          <small>{STRENGTH[st]}</small>
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <Button type="submit" busy={busy} disabled={!f.username || !f.contact || f.password.length < 8}>
        Продолжить
      </Button>
    </form>
  );
}

function CodeStep({ step, busy, error, run, finish, go }: Common & { step: Extract<Step, { s: 'signup-code' | 'device' | 'forgot-code' }>; finish: (r: LoginResult) => Promise<void> }) {
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [wait, setWait] = useState(60);
  useEffect(() => {
    const t = setInterval(() => setWait((w) => Math.max(0, w - 1)), 1000);
    return () => clearInterval(t);
  }, []);
  const forgot = step.s === 'forgot-code';
  const submit = (c = code) =>
    run(async () => {
      if (step.s === 'signup-code') await finish(await post<LoginResult>('/auth/register/verify', { ticket: step.ticket, code: c }));
      else if (step.s === 'device') await finish(await post<LoginResult>('/auth/login/device', { ticket: step.ticket, code: c }));
      else {
        await post('/auth/reset/verify', { ticket: step.ticket, code: c, password });
        toast('Пароль изменён. Войдите с новым паролем.');
        go({ s: 'login' });
      }
    });
  const resend = () =>
    run(async () => {
      const r = await post<{ resendIn: number }>('/auth/code/resend', { ticket: step.ticket });
      setWait(r.resendIn);
      toast('Новый код отправлен');
    });
  const title = step.s === 'signup-code' ? 'Подтвердите аккаунт' : step.s === 'device' ? 'Новое устройство' : 'Восстановление доступа';
  const sub =
    step.s === 'device'
      ? `Вы входите с нового устройства. Код отправлен на ${step.sentTo ?? 'ваш контакт'}.`
      : `Мы отправили код на ${step.sentTo ?? 'ваш контакт'}. Он действует 15 минут.`;
  return (
    <form
      className="auth__form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      noValidate
    >
      <Head title={title} sub={sub} back={() => go({ s: forgot ? 'forgot' : 'login' })} />
      <CodeInput value={code} onChange={setCode} onComplete={forgot ? undefined : (c) => void submit(c)} disabled={busy} label="Код из письма или SMS" />
      {forgot && <Field label="Новый пароль" type="password" icon={<Lock size={17} />} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
      {error && <p className="form-error" role="alert">{error}</p>}
      <Button type="submit" busy={busy} disabled={code.length < 6 || (forgot && password.length < 8)}>
        {forgot ? 'Сменить пароль' : 'Подтвердить'}
      </Button>
      <p className="auth__switch">
        {wait > 0 ? (
          <>Отправить код ещё раз через {wait} сек.</>
        ) : (
          <button type="button" className="link" onClick={resend} disabled={busy}>
            Отправить код ещё раз
          </button>
        )}
      </p>
    </form>
  );
}

function Mfa({ ticket, busy, error, run, finish, go }: Common & { ticket: string; finish: (r: LoginResult) => Promise<void> }) {
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(false);
  const submit = (c = code) => run(async () => finish(await post<LoginResult>('/auth/login/mfa', { ticket, code: c })));
  return (
    <form
      className="auth__form"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      noValidate
    >
      <Head
        title="Двухфакторная защита"
        sub={recovery ? 'Введите один из резервных кодов, которые вы сохранили при включении защиты.' : 'Введите 6 цифр из приложения-аутентификатора.'}
        back={() => go({ s: 'login' })}
      />
      {recovery ? (
        <Field label="Резервный код" icon={<KeyRound size={17} />} placeholder="abcd-2345" value={code} onChange={(e) => setCode(e.target.value)} autoFocus autoComplete="off" />
      ) : (
        <CodeInput value={code} onChange={setCode} onComplete={(c) => void submit(c)} disabled={busy} label="Код из приложения" />
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <Button type="submit" busy={busy} disabled={recovery ? code.length < 8 : code.length < 6}>
        <ShieldCheck size={18} /> Войти
      </Button>
      <p className="auth__switch">
        <button
          type="button"
          className="link"
          onClick={() => {
            setRecovery(!recovery);
            setCode('');
          }}
        >
          {recovery ? 'Ввести код из приложения' : 'Нет доступа к приложению? Резервный код'}
        </button>
      </p>
    </form>
  );
}

function Forgot({ busy, error, run, go }: Common) {
  const [contact, setContact] = useState('');
  return (
    <form
      className="auth__form"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          const r = await post<CodeStart>('/auth/reset', { contact });
          go({ s: 'forgot-code', ticket: r.ticket, sentTo: r.sentTo });
        });
      }}
      noValidate
    >
      <Head title="Забыли пароль?" sub="Укажите почту или телефон от аккаунта — пришлём код для смены пароля." back={() => go({ s: 'login' })} />
      <Field label="Почта или телефон" icon={<Mail size={17} />} autoComplete="email" value={contact} onChange={(e) => setContact(e.target.value)} autoFocus />
      {error && <p className="form-error" role="alert">{error}</p>}
      <Button type="submit" busy={busy} disabled={!contact}>
        Получить код
      </Button>
    </form>
  );
}
