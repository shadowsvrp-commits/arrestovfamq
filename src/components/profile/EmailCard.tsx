'use client';

import { MailCheck, MailWarning, Pencil, Send } from 'lucide-react';
import { useActionState, useState } from 'react';
import { confirmEmailCode, requestEmailCode, type EmailState } from '@/app/actions/profile';
import { keepValues } from '@/lib/form-client';

type Props = { email: string | null; verified: boolean; mailReady: boolean; need: boolean };

/** Привязка почты: один аккаунт — одна почта, чтобы не плодить ники и не обходить блокировку. */
export function EmailCard({ email, verified, mailReady, need }: Props) {
  const [open, setOpen] = useState(need);
  const [round, setRound] = useState(0);
  const restart = () => setRound((n) => n + 1);

  return (
    <section className="panel panel--pad email-card" aria-labelledby="em-title" id="email">
      <h2 className="h-card" id="em-title">Почта</h2>
      <div className="email-card__now">
        {email ? (
          <>
            {verified || !mailReady ? <MailCheck size={22} aria-hidden="true" /> : <MailWarning size={22} aria-hidden="true" />}
            <div style={{ minWidth: 0 }}>
              <p className="email-card__addr">{email}</p>
              <p className="small muted">
                {verified ? 'Подтверждена' : mailReady ? 'Не подтверждена — запросите код' : 'Привязана'}
              </p>
            </div>
          </>
        ) : (
          <>
            <MailWarning size={22} aria-hidden="true" />
            <p className="small">Почта не привязана</p>
          </>
        )}
        {!open && (
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => { setOpen(true); restart(); }}>
            <Pencil size={15} /> {email ? (verified || !mailReady ? 'Сменить' : 'Подтвердить') : 'Привязать'}
          </button>
        )}
      </div>
      <p className="small muted">
        Одна почта — один аккаунт. Если аккаунт заблокируют, эта почта тоже попадёт под блокировку. Адрес видят только
        вы и старшая администрация.
      </p>
      {open && (
        <EmailFlow
          key={round}
          initial={email && !verified && mailReady ? email : ''}
          onRestart={restart}
          onCancel={need ? undefined : () => setOpen(false)}
        />
      )}
    </section>
  );
}

function EmailFlow({ initial, onRestart, onCancel }: { initial: string; onRestart: () => void; onCancel?: () => void }) {
  const [state, action, pending] = useActionState(
    (prev: EmailState, form: FormData) => (form.get('step') === 'code' ? confirmEmailCode(prev, form) : requestEmailCode(prev, form)),
    undefined,
  );

  if (state?.ok) return <p className="form-ok" role="status">{state.ok}</p>;

  if (state?.step === 'code' && state.token) {
    return (
      <div className="email-flow">
        <form onSubmit={keepValues(action)} className="email-flow__form">
          <p className="small">
            Отправили 6 цифр на <b>{state.email}</b>. Письмо может прийти через минуту; загляните в «Спам».
          </p>
          <input type="hidden" name="step" value="code" />
          <input type="hidden" name="token" value={state.token} />
          <input type="hidden" name="email" value={state.email} />
          <label className="field">
            <span className="field__label">Код из письма</span>
            <input className="input input--big" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus placeholder="000000" />
          </label>
          <p className="form-error" role="alert">{state.error ?? ''}</p>
          <button type="submit" className="btn btn--accent" disabled={pending}>
            <MailCheck size={18} /> {pending ? 'Проверяем…' : 'Подтвердить'}
          </button>
        </form>
        <button type="button" className="link-btn" onClick={onRestart}>Другой адрес или новый код</button>
      </div>
    );
  }

  return (
    <form onSubmit={keepValues(action)} className="email-flow__form">
      <label className="field">
        <span className="field__label">Электронная почта</span>
        <input className="input" name="email" type="email" autoComplete="email" required maxLength={254} defaultValue={initial} placeholder="name@gmail.com" />
      </label>
      <p className="form-error" role="alert">{state?.error ?? ''}</p>
      <div className="email-flow__btns">
        <button type="submit" className="btn btn--accent" disabled={pending}>
          <Send size={17} /> {pending ? 'Секунду…' : 'Продолжить'}
        </button>
        {onCancel && (
          <button type="button" className="btn btn--ghost" onClick={onCancel}>Отмена</button>
        )}
      </div>
    </form>
  );
}
