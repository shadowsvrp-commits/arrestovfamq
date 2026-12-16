import { Check, Eye, EyeOff, Loader2, X } from 'lucide-react';
import { type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { STATUS_LABEL, type Frame, type Presence } from '../lib/types';

export function Button({ variant = 'primary', busy, children, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'ghost' | 'quiet' | 'danger'; busy?: boolean }) {
  return (
    <button {...rest} className={`btn btn--${variant} ${className}`} disabled={rest.disabled || busy} aria-busy={busy || undefined}>
      {busy && <Loader2 className="spin" size={16} aria-hidden="true" />}
      {children}
    </button>
  );
}

export function IconButton({ label, children, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" {...rest} className={`icon-btn ${className}`} aria-label={label} title={label}>
      {children}
    </button>
  );
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string; icon?: ReactNode };
export function Field({ label, hint, error, icon, type, ...rest }: FieldProps) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const isPass = type === 'password';
  return (
    // Подпись привязана только к полю: кнопка «показать пароль» не попадает в его имя для экранного диктора
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <span className="field__box" data-error={!!error || undefined} onMouseDown={(e) => e.target === e.currentTarget && (e.preventDefault(), document.getElementById(id)?.focus())}>
        {icon && <span className="field__icon" aria-hidden="true">{icon}</span>}
        <input id={id} {...rest} type={isPass && shown ? 'text' : type} aria-invalid={!!error || undefined} aria-describedby={hint || error ? `${id}-h` : undefined} />
        {isPass && (
          <button type="button" className="field__eye" onClick={() => setShown((s) => !s)} aria-label={shown ? 'Скрыть пароль' : 'Показать пароль'}>
            {shown ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        )}
      </span>
      {(error || hint) && (
        <span id={`${id}-h`} className={error ? 'field__error' : 'field__hint'} role={error ? 'alert' : undefined}>
          {error || hint}
        </span>
      )}
    </div>
  );
}

/** Шесть клеток для кода: вставка из буфера, стрелки, Backspace. */
export function CodeInput({ value, onChange, onComplete, disabled, length = 6, label = 'Код' }: { value: string; onChange: (v: string) => void; onComplete?: (v: string) => void; disabled?: boolean; length?: number; label?: string }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => refs.current[0]?.focus(), []);
  const set = (next: string) => {
    const v = next.replace(/\D/g, '').slice(0, length);
    onChange(v);
    if (v.length === length) onComplete?.(v);
    refs.current[Math.min(v.length, length - 1)]?.focus();
  };
  return (
    <div className="code" role="group" aria-label={label}>
      {Array.from({ length }, (_, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          className="code__cell"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`${label}: цифра ${i + 1}`}
          maxLength={length}
          disabled={disabled}
          value={value[i] ?? ''}
          onChange={(e) => {
            const typed = e.target.value.replace(/\D/g, '');
            if (typed.length > 1) return set(value.slice(0, i) + typed);
            set((value.slice(0, i) + typed + value.slice(i + 1)).slice(0, length));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !value[i] && i > 0) {
              e.preventDefault();
              onChange(value.slice(0, i - 1));
              refs.current[i - 1]?.focus();
            }
            if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
            if (e.key === 'ArrowRight' && i < length - 1) refs.current[i + 1]?.focus();
          }}
          onPaste={(e) => {
            e.preventDefault();
            set(e.clipboardData.getData('text'));
          }}
          onFocus={(e) => e.target.select()}
        />
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className="toggle">
      <span className="toggle__text">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle__track" aria-hidden="true" />
    </label>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className={`modal${wide ? ' modal--wide' : ''}`} aria-label={title} onClose={onClose} onCancel={(e) => (e.preventDefault(), onClose())} onMouseDown={(e) => e.target === ref.current && onClose()}>
      <div className="modal__head">
        <h2>{title}</h2>
        <IconButton label="Закрыть" onClick={onClose}>
          <X size={18} />
        </IconButton>
      </div>
      <div className="modal__body">{children}</div>
    </dialog>
  );
}

// ───────── Всплывающие сообщения ─────────
type Toast = { id: number; text: string; kind: 'ok' | 'error' };
let toasts: Toast[] = [];
const subs = new Set<() => void>();
export function toast(text: string, kind: Toast['kind'] = 'ok') {
  const id = Date.now() + Math.random();
  // Не больше трёх сразу; ошибки держим дольше, чтобы успеть прочитать
  toasts = [...toasts.filter((t) => t.text !== text), { id, text, kind }].slice(-3);
  subs.forEach((f) => f());
  setTimeout(
    () => {
      toasts = toasts.filter((t) => t.id !== id);
      subs.forEach((f) => f());
    },
    kind === 'error' ? 6000 : 3000,
  );
}
export function Toasts() {
  const list = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => toasts,
  );
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="toast" data-kind={t.kind}>
          {t.kind === 'ok' ? <Check size={16} /> : <X size={16} />} {t.text}
        </div>
      ))}
    </div>
  );
}

// ───────── Аватар с рамкой и статусом ─────────
export function Avatar({ src, name, size = 40, frame = 'none', presence, accent }: { src: string | null; name: string; size?: number; frame?: Frame; presence?: Presence | null; accent?: string }) {
  const letter = name.trim().slice(0, 1).toUpperCase() || '?';
  return (
    <span className="avatar" data-frame={frame} style={{ ['--size' as string]: `${size}px`, ['--accent-user' as string]: accent }}>
      {src ? <img src={src} alt="" loading="lazy" decoding="async" draggable={false} /> : <span className="avatar__letter">{letter}</span>}
      {presence && <span className="avatar__dot" data-presence={presence} title={STATUS_LABEL[presence]} />}
    </span>
  );
}

export function Spinner({ label = 'Загрузка' }: { label?: string }) {
  return (
    <span className="spinner" role="status" aria-label={label}>
      <Loader2 className="spin" size={22} />
    </span>
  );
}

export function useAsync<T>(fn: (signal: AbortSignal) => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: undefined }));
    fn(ctl.signal)
      .then((data) => !ctl.signal.aborted && setState({ data, loading: false }))
      .catch((e: Error) => !ctl.signal.aborted && e.name !== 'AbortError' && setState({ error: e.message, loading: false }));
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { ...state, reload: () => setTick((t) => t + 1), set: (data: T) => setState({ data, loading: false }) };
}
