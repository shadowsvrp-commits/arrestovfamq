'use client';

import { Check, Gamepad2, KeyRound, ShieldAlert, X } from 'lucide-react';
import { useActionState, useState } from 'react';
import { gameLinkStep, type LinkState } from '@/app/actions/galaxy';

/** «K7QD4ZPM» → «K7QD-4ZPM» прямо при вводе. */
const pretty = (raw: string) => {
  const s = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  return s.length > 4 ? `${s.slice(0, 4)}-${s.slice(4)}` : s;
};

export function GameLinkForm({ initial }: { initial: string }) {
  const [state, action, pending] = useActionState<LinkState, FormData>(gameLinkStep, undefined);
  const [code, setCode] = useState(pretty(initial));

  if (state?.step === 'done') {
    return (
      <div className="gl-done" role="status">
        <Check size={22} aria-hidden="true" />
        <p>{state.ok}</p>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => location.assign('/shader/link')}>Подключить ещё одно устройство</button>
      </div>
    );
  }

  if (state?.step === 'confirm') {
    return (
      <form action={action} className="gl-form">
        <input type="hidden" name="code" value={state.code} />
        <div className="gl-ask">
          <span className="gl-ask__icon" aria-hidden="true"><Gamepad2 size={26} /></span>
          <div>
            <p className="gl-ask__title">{state.device}</p>
            <p className="small muted">просит доступ к Галактике · код {state.code} · действует ещё {state.minutesLeft} мин</p>
          </div>
        </div>
        <p className="notice notice--warn small">
          <ShieldAlert size={18} aria-hidden="true" />
          <span>Разрешайте, только если этот код показывает <b>ваша</b> игра прямо сейчас. Игра получит доступ к вашему пилоту в Галактике — и больше ни к чему: не к сообщениям, серверам и настройкам аккаунта.</span>
        </p>
        <p className="form-error" role="alert">{state.error ?? ''}</p>
        <div className="gl-btns">
          <button type="submit" name="answer" value="allow" className="btn btn--accent" disabled={pending}><Check size={18} /> Разрешить</button>
          <button type="submit" name="answer" value="deny" className="btn btn--ghost" disabled={pending}><X size={18} /> Отклонить</button>
        </div>
      </form>
    );
  }

  return (
    <form action={action} className="gl-form">
      <label className="field">
        <span className="field__label">Код из игры</span>
        <input
          className="input input--big gl-code"
          name="code"
          value={code}
          onChange={(e) => setCode(pretty(e.target.value))}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={9}
          placeholder="XXXX-XXXX"
          required
          autoFocus
        />
      </label>
      <p className="form-error" role="alert">{state?.error ?? ''}</p>
      <button type="submit" className="btn btn--accent" disabled={pending}>
        <KeyRound size={18} /> {pending ? 'Проверяем…' : 'Продолжить'}
      </button>
    </form>
  );
}
