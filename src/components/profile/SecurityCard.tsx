'use client';

import {
  AlertTriangle,
  Copy,
  Download,
  KeyRound,
  LaptopMinimal,
  LogIn,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  ShieldPlus,
  Smartphone,
} from 'lucide-react';
import { startTransition, useActionState, useState } from 'react';
import {
  confirmMfa,
  disableMfa,
  regenRecovery,
  revokeOtherSessions,
  revokeSession,
  startMfa,
  type MfaSetup,
  type MfaState,
} from '@/app/actions/security';
import { keepValues } from '@/lib/form-client';
import { fmtDayTime, plural } from '@/lib/format';
import type { EventKind, SecurityOverview } from '@/lib/security';

const EVENT: Record<EventKind, { label: string; warn?: boolean }> = {
  login: { label: 'Вход' },
  login_failed: { label: 'Неверный пароль', warn: true },
  mfa_failed: { label: 'Неверный код второго шага', warn: true },
  new_device: { label: 'Вход с нового устройства', warn: true },
  recovery_used: { label: 'Использован резервный код', warn: true },
  password_changed: { label: 'Пароль изменён' },
  mfa_on: { label: 'Включена двухэтапная проверка' },
  mfa_off: { label: 'Выключена двухэтапная проверка', warn: true },
  session_revoked: { label: 'Завершён сеанс' },
  sessions_revoked: { label: 'Завершены все другие сеансы' },
  game_linked: { label: 'Игре Phantoms Elite Master дан доступ к Галактике', warn: true },
  game_revoked: { label: 'Отозван доступ игры Phantoms Elite Master' },
};

const isPhone = (device: string) => /iPhone|iPad|Android/.test(device);

/** Защита аккаунта, как в SHADER: двухэтапная проверка, устройства и история входов. */
const LOG_SHORT = 6;

export function SecurityCard({ data, nick }: { data: SecurityOverview; nick: string }) {
  const others = data.sessions.filter((s) => !s.current).length;
  const [allLog, setAllLog] = useState(false);
  const log = allLog ? data.events : data.events.slice(0, LOG_SHORT);
  return (
    <section className="panel panel--pad sec-card" aria-labelledby="sec-title" id="security">
      <div className="sec-card__head">
        <h2 className="h-card" id="sec-title">Безопасность</h2>
        <span className={`sec-badge ${data.mfaOn ? 'sec-badge--ok' : ''}`}>
          {data.mfaOn ? <ShieldCheck size={15} aria-hidden="true" /> : <ShieldOff size={15} aria-hidden="true" />}
          {data.mfaOn ? 'Защита включена' : 'Только пароль'}
        </span>
      </div>

      <MfaBlock data={data} nick={nick} />

      <div className="sec-block">
        <div className="sec-block__title">
          <MonitorSmartphone size={18} aria-hidden="true" />
          <h3>Устройства</h3>
          <span className="small muted">{data.sessions.length}</span>
        </div>
        <ul className="sec-list">
          {data.sessions.map((s) => (
            <li key={s.id} className={`sec-item ${s.current ? 'sec-item--current' : ''}`}>
              <span className="sec-item__icon" aria-hidden="true">
                {isPhone(s.device) ? <Smartphone size={18} /> : <LaptopMinimal size={18} />}
              </span>
              <div className="sec-item__body">
                <p className="sec-item__name">{s.device}</p>
                <p className="small muted">
                  {[s.place, s.current ? 'это устройство' : `был в сети ${fmtDayTime(s.lastSeen)}`].filter(Boolean).join(' · ')}
                </p>
              </div>
              {!s.current && (
                <form action={revokeSession}>
                  <input type="hidden" name="id" value={s.id} />
                  <button type="submit" className="btn btn--ghost btn--sm" aria-label={`Завершить сеанс: ${s.device}`}>
                    <LogOut size={15} /> Завершить
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
        {others > 0 && (
          <form action={revokeOtherSessions}>
            <button type="submit" className="btn btn--danger btn--sm">
              <LogOut size={15} /> Завершить все другие ({others})
            </button>
          </form>
        )}
      </div>

      <div className="sec-block">
        <div className="sec-block__title">
          <LogIn size={18} aria-hidden="true" />
          <h3>История входов</h3>
        </div>
        {data.events.length === 0 ? (
          <p className="small muted">Записей пока нет — история ведётся с этого обновления.</p>
        ) : (
          <ul className="sec-log">
            {log.map((e) => {
              const ev = EVENT[e.kind];
              return (
                <li key={e.id} className={ev.warn ? 'warn' : ''}>
                  {ev.warn ? <AlertTriangle size={15} aria-hidden="true" /> : <span className="sec-log__dot" aria-hidden="true" />}
                  <span className="sec-log__what">{ev.label}</span>
                  <span className="sec-log__where small muted">{[e.device, e.place].filter(Boolean).join(' · ')}</span>
                  <time className="small muted" dateTime={e.at}>{fmtDayTime(e.at)}</time>
                </li>
              );
            })}
          </ul>
        )}
        {data.events.length > LOG_SHORT && (
          <button type="button" className="link-btn" aria-expanded={allLog} onClick={() => setAllLog((v) => !v)}>
            {allLog ? 'Свернуть' : `Показать все (${data.events.length})`}
          </button>
        )}
        <p className="small muted">
          Видите вход, который делали не вы? Смените пароль — остальные устройства выйдут сами — и включите двухэтапную
          проверку.
        </p>
      </div>
    </section>
  );
}

function MfaBlock({ data, nick }: { data: SecurityOverview; nick: string }) {
  const [setup, setSetup] = useState<MfaSetup>(undefined);
  const [busy, setBusy] = useState(false);
  const [confirmState, confirmAction, confirmPending] = useActionState(confirmMfa, undefined);
  const [mode, setMode] = useState<'idle' | 'regen' | 'off'>('idle');
  const [seen, setSeen] = useState(false);

  const begin = () => {
    setBusy(true);
    startTransition(async () => {
      setSetup(await startMfa());
      setBusy(false);
    });
  };

  if (confirmState?.codes && !seen) {
    return <RecoveryCodes codes={confirmState.codes} nick={nick} title={confirmState.ok} onDone={() => setSeen(true)} />;
  }

  if (!data.mfaOn) {
    return (
      <div className="sec-block">
        <div className="sec-block__title">
          <ShieldPlus size={18} aria-hidden="true" />
          <h3>Двухэтапная проверка</h3>
        </div>
        {!setup?.qr ? (
          <>
            <p className="small muted">
              Даже если пароль узнают, без кода из телефона в аккаунт не войти. Подойдёт любое приложение-аутентификатор:
              Google Authenticator, Microsoft Authenticator, Яндекс Ключ, Aegis, 1Password.
            </p>
            {setup?.error && <p className="form-error" role="alert">{setup.error}</p>}
            <button type="button" className="btn btn--accent btn--sm" onClick={begin} disabled={busy}>
              <ShieldPlus size={16} /> {busy ? 'Готовим…' : 'Включить'}
            </button>
          </>
        ) : (
          <form onSubmit={keepValues(confirmAction)} className="mfa-setup">
            <div className="mfa-setup__qr">
              <Qr data={setup.qr} />
            </div>
            <div className="mfa-setup__steps">
              <ol className="small">
                <li>Отсканируйте QR-код в приложении-аутентификаторе.</li>
                <li>
                  Или добавьте ключ вручную:{' '}
                  <code className="mfa-key">{setup.secret}</code>
                </li>
                <li>Введите 6 цифр, которые покажет приложение.</li>
              </ol>
              <a className="small" href={setup.uri}>Открыть в приложении на этом устройстве</a>
              <label className="field">
                <span className="field__label">Код из приложения</span>
                <input
                  className="input input--big"
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9 ]{6,7}"
                  maxLength={7}
                  required
                  placeholder="000000"
                />
              </label>
              <p className="form-error" role="alert">{confirmState?.error ?? ''}</p>
              <div className="row-gap">
                <button type="submit" className="btn btn--accent btn--sm" disabled={confirmPending}>
                  <ShieldCheck size={16} /> {confirmPending ? 'Проверяем…' : 'Подтвердить'}
                </button>
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSetup(undefined)}>
                  Отмена
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="sec-block">
      <div className="sec-block__title">
        <ShieldCheck size={18} aria-hidden="true" />
        <h3>Двухэтапная проверка</h3>
      </div>
      <p className="small muted">
        Включена{data.mfaSince ? ` с ${fmtDayTime(data.mfaSince)}` : ''}. Резервных кодов осталось:{' '}
        <b className={data.recoveryLeft <= 2 ? 'text-warn' : ''}>{data.recoveryLeft}</b>
        {data.recoveryLeft <= 2 && ' — создайте новые, пока есть доступ к приложению.'}
      </p>
      {mode === 'idle' && (
        <div className="row-gap">
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setMode('regen')}>
            <RefreshCw size={15} /> Новые резервные коды
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setMode('off')}>
            <ShieldOff size={15} /> Выключить
          </button>
        </div>
      )}
      {mode === 'regen' && <RegenForm nick={nick} onCancel={() => setMode('idle')} />}
      {mode === 'off' && <DisableForm onCancel={() => setMode('idle')} />}
    </div>
  );
}

function RegenForm({ nick, onCancel }: { nick: string; onCancel: () => void }) {
  const [state, action, pending] = useActionState<MfaState, FormData>(regenRecovery, undefined);
  if (state?.codes) return <RecoveryCodes codes={state.codes} nick={nick} title={state.ok} onDone={onCancel} />;
  return (
    <form onSubmit={keepValues(action)} className="sec-form">
      <label className="field">
        <span className="field__label">Код из приложения</span>
        <input className="input" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required placeholder="000000" />
      </label>
      <p className="form-error" role="alert">{state?.error ?? ''}</p>
      <div className="row-gap">
        <button type="submit" className="btn btn--accent btn--sm" disabled={pending}>
          <RefreshCw size={15} /> {pending ? 'Создаём…' : 'Создать'}
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onCancel}>Отмена</button>
      </div>
    </form>
  );
}

function DisableForm({ onCancel }: { onCancel: () => void }) {
  const [state, action, pending] = useActionState<MfaState, FormData>(disableMfa, undefined);
  return (
    <form onSubmit={keepValues(action)} className="sec-form">
      <p className="small">Без второго шага в аккаунт сможет войти любой, кто узнает пароль.</p>
      <label className="field">
        <span className="field__label">Пароль</span>
        <input className="input" name="password" type="password" autoComplete="current-password" required maxLength={128} />
      </label>
      <label className="field">
        <span className="field__label">Код из приложения или резервный код</span>
        <input className="input" name="code" autoComplete="one-time-code" autoCapitalize="off" spellCheck={false} maxLength={10} required />
      </label>
      <p className="form-error" role="alert">{state?.error ?? ''}</p>
      <div className="row-gap">
        <button type="submit" className="btn btn--danger btn--sm" disabled={pending}>
          <ShieldOff size={15} /> {pending ? 'Выключаем…' : 'Выключить защиту'}
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onCancel}>Отмена</button>
      </div>
    </form>
  );
}

function RecoveryCodes({ codes, nick, title, onDone }: { codes: string[]; nick: string; title?: string; onDone?: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = `Резервные коды SHADER для ${nick}\nКаждый код срабатывает один раз.\n\n${codes.join('\n')}\n`;
  const copy = () =>
    navigator.clipboard?.writeText(text).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `shader-${nick}-codes.txt` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="sec-block sec-codes" role="region" aria-label="Резервные коды">
      <div className="sec-block__title">
        <KeyRound size={18} aria-hidden="true" />
        <h3>{title ?? 'Резервные коды'}</h3>
      </div>
      <p className="small">
        Сохраните {codes.length} {plural(codes.length, ['код', 'кода', 'кодов'])} в надёжном месте. Они нужны, если телефон
        потеряется. <b>Больше мы их не покажем.</b>
      </p>
      <ul className="sec-codes__grid">
        {codes.map((c) => (
          <li key={c}><code>{c}</code></li>
        ))}
      </ul>
      <div className="row-gap">
        <button type="button" className="btn btn--ghost btn--sm" onClick={copy}>
          <Copy size={15} /> {copied ? 'Скопировано' : 'Копировать'}
        </button>
        <button type="button" className="btn btn--ghost btn--sm" onClick={download}>
          <Download size={15} /> Скачать .txt
        </button>
        {onDone && (
          <button type="button" className="btn btn--accent btn--sm" onClick={onDone}>Я сохранил коды</button>
        )}
      </div>
    </div>
  );
}

function Qr({ data }: { data: boolean[][] }) {
  const n = data.length;
  let d = '';
  data.forEach((row, y) => row.forEach((on, x) => on && (d += `M${x} ${y}h1v1h-1z`)));
  return (
    <svg viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" role="img" aria-label="QR-код для приложения-аутентификатора">
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#0b0b0d" />
    </svg>
  );
}
