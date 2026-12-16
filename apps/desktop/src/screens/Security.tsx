import { startRegistration } from '@simplewebauthn/browser';
import { Copy, Fingerprint, KeyRound, Laptop, LogOut, ShieldCheck, ShieldOff, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { del, get, post } from '../lib/api';
import { useSession } from '../lib/session';
import type { Me } from '../lib/types';
import { Button, CodeInput, Field, Modal, toast, useAsync } from '../ui/kit';
import { errText } from './Settings';

type Sess = { id: number; client: string; ip: string | null; userAgent: string; createdAt: string; lastSeenAt: string; current: boolean };
type Ev = { id: number; kind: string; ip: string | null; client: string; at: string };
type Pk = { id: number; name: string; createdAt: string; lastUsedAt: string | null };

const EVENT: Record<string, string> = {
  register: 'Регистрация',
  login: 'Вход',
  login_passkey: 'Вход ключом доступа',
  login_failed: 'Неверный пароль',
  mfa_failed: 'Неверный код 2FA',
  new_device: 'Новое устройство',
  logout: 'Выход',
  password_changed: 'Пароль изменён',
  password_reset: 'Пароль восстановлен',
  contact_added: 'Контакт добавлен',
  contact_changed: 'Контакт изменён',
  contact_removed: 'Контакт отвязан',
  mfa_enabled: '2FA включена',
  mfa_disabled: '2FA выключена',
  recovery_regenerated: 'Новые резервные коды',
  recovery_used: 'Использован резервный код',
  passkey_added: 'Добавлен ключ доступа',
  passkey_removed: 'Удалён ключ доступа',
  session_revoked: 'Сеанс завершён',
  devices_forgotten: 'Устройства забыты',
};
const DANGER = new Set(['login_failed', 'mfa_failed', 'new_device', 'password_reset', 'recovery_used', 'mfa_disabled']);
const when = (s: string) => new Date(s).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });

export function Security() {
  const { me, setMe } = useSession();
  const sessions = useAsync((s) => get<Sess[]>('/me/sessions', s), []);
  const history = useAsync((s) => get<Ev[]>('/me/history', s), []);
  const passkeys = useAsync((s) => get<Pk[]>('/me/passkeys', s), []);
  const [modal, setModal] = useState<null | 'mfa-on' | 'mfa-off' | 'recovery'>(null);
  const refreshMe = async () => setMe(await get<Me>('/me'));

  async function revoke(id: number) {
    try {
      await del(`/me/sessions/${id}`);
      sessions.reload();
      history.reload();
      toast('Сеанс завершён');
    } catch (e) {
      toast(errText(e), 'error');
    }
  }
  async function revokeOthers() {
    if (!confirm('Выйти на всех других устройствах?')) return;
    const r = await post<{ closed: number }>('/me/sessions/revoke-others');
    sessions.reload();
    history.reload();
    toast(`Завершено сеансов: ${r.closed}`);
  }
  async function addPasskey() {
    try {
      const options = await post<Parameters<typeof startRegistration>[0]['optionsJSON']>('/me/passkeys/options');
      let response;
      try {
        response = await startRegistration({ optionsJSON: options });
      } catch {
        return toast('Добавление ключа отменено или недоступно на этом устройстве', 'error');
      }
      const name = prompt('Как назвать ключ? Например: «Ноутбук» или «Телефон»', 'Мой ключ') ?? 'Ключ доступа';
      await post('/me/passkeys', { response, name });
      passkeys.reload();
      await refreshMe();
      toast('Ключ доступа добавлен');
    } catch (e) {
      toast(errText(e), 'error');
    }
  }
  async function removePasskey(pk: Pk) {
    if (!confirm(`Удалить ключ «${pk.name}»?`)) return;
    await del(`/me/passkeys/${pk.id}`);
    passkeys.reload();
    await refreshMe();
  }

  return (
    <div className="stack">
      <h2 className="h2">Безопасность</h2>

      <div className="card rows">
        <div className="row">
          <div className="row__icon">{me.security.mfa ? <ShieldCheck size={20} /> : <ShieldOff size={20} />}</div>
          <div>
            <b>Двухфакторная защита {me.security.mfa ? '— включена' : '— выключена'}</b>
            <small>Кроме пароля, при входе нужен код из приложения-аутентификатора (Google Authenticator, Яндекс Ключ, Aegis).</small>
          </div>
          {me.security.mfa ? (
            <div className="row__actions">
              <Button variant="quiet" onClick={() => setModal('recovery')}>
                Резервные коды
              </Button>
              <Button variant="ghost" onClick={() => setModal('mfa-off')}>
                Выключить
              </Button>
            </div>
          ) : (
            <Button onClick={() => setModal('mfa-on')}>Включить</Button>
          )}
        </div>
        <div className="row">
          <div className="row__icon">
            <Fingerprint size={20} />
          </div>
          <div>
            <b>Ключи доступа</b>
            <small>Вход по отпечатку, лицу или PIN-коду устройства — без пароля. Ключ хранится на вашем устройстве.</small>
          </div>
          <Button variant="ghost" onClick={addPasskey}>
            Добавить ключ
          </Button>
        </div>
        {passkeys.data?.map((pk) => (
          <div key={pk.id} className="row row--sub">
            <KeyRound size={16} aria-hidden="true" />
            <div>
              <b>{pk.name}</b>
              <small>Добавлен {when(pk.createdAt)}{pk.lastUsedAt ? ` · последний вход ${when(pk.lastUsedAt)}` : ''}</small>
            </div>
            <Button variant="quiet" aria-label={`Удалить ключ ${pk.name}`} onClick={() => removePasskey(pk)}>
              <Trash2 size={15} />
            </Button>
          </div>
        ))}
      </div>

      <div className="card rows">
        <div className="row">
          <div>
            <b>Активные устройства</b>
            <small>Где сейчас открыт ваш аккаунт. Незнакомое — завершите и смените пароль.</small>
          </div>
          {(sessions.data?.length ?? 0) > 1 && (
            <Button variant="ghost" onClick={revokeOthers}>
              <LogOut size={15} /> Выйти на других
            </Button>
          )}
        </div>
        {sessions.data?.map((s) => (
          <div key={s.id} className="row row--sub" data-current={s.current || undefined}>
            <Laptop size={18} aria-hidden="true" />
            <div>
              <b>
                {s.client || 'Неизвестное приложение'} {s.current && <span className="tag tag--ok">это устройство</span>}
              </b>
              <small>
                IP {s.ip ?? '—'} · вход {when(s.createdAt)} · активность {when(s.lastSeenAt)}
              </small>
            </div>
            {!s.current && (
              <Button variant="quiet" onClick={() => revoke(s.id)}>
                Завершить
              </Button>
            )}
          </div>
        ))}
        <div className="row row--sub">
          <div>
            <small>Забыть доверенные устройства: при следующем входе везде попросим код.</small>
          </div>
          <Button
            variant="quiet"
            onClick={async () => {
              await post('/me/devices/forget');
              toast('Устройства забыты');
              history.reload();
            }}
          >
            Забыть
          </Button>
        </div>
      </div>

      <div className="card">
        <b>История входов и изменений</b>
        <ul className="history">
          {history.data?.slice(0, 30).map((e) => (
            <li key={e.id} data-danger={DANGER.has(e.kind) || undefined}>
              <span>{EVENT[e.kind] ?? e.kind}</span>
              <small>
                {e.client || 'Неизвестное приложение'} · IP {e.ip ?? '—'}
              </small>
              <time>{when(e.at)}</time>
            </li>
          ))}
        </ul>
      </div>

      {modal === 'mfa-on' && (
        <MfaSetup
          onClose={() => setModal(null)}
          onDone={async () => {
            await refreshMe();
            history.reload();
          }}
        />
      )}
      {modal === 'mfa-off' && (
        <MfaOff
          onClose={() => setModal(null)}
          onDone={async () => {
            setModal(null);
            await refreshMe();
            history.reload();
            toast('Двухфакторная защита выключена');
          }}
        />
      )}
      {modal === 'recovery' && <RecoveryRegen onClose={() => setModal(null)} />}
    </div>
  );
}

function RecoveryList({ codes }: { codes: string[] }) {
  return (
    <div className="recovery">
      <p>Сохраните эти коды в надёжном месте. Каждый срабатывает один раз — если телефон с аутентификатором потеряется.</p>
      <ol className="recovery__codes">
        {codes.map((c) => (
          <li key={c}>
            <code>{c}</code>
          </li>
        ))}
      </ol>
      <Button
        variant="ghost"
        onClick={async () => {
          await navigator.clipboard.writeText(codes.join('\n')).catch(() => {});
          toast('Коды скопированы');
        }}
      >
        <Copy size={15} /> Скопировать
      </Button>
    </div>
  );
}

function MfaSetup({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<void> }) {
  const setup = useAsync(() => post<{ secret: string; url: string; qr: string }>('/me/mfa/setup'), []);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await post<{ recoveryCodes: string[] }>('/me/mfa/enable', { code, password });
      setCodes(r.recoveryCodes);
      await onDone();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Двухфакторная защита" onClose={onClose} wide>
      {codes ? (
        <div className="stack">
          <p className="ok-text">
            <ShieldCheck size={18} /> Защита включена.
          </p>
          <RecoveryList codes={codes} />
          <Button onClick={onClose}>Готово, коды сохранил</Button>
        </div>
      ) : (
        <form className="mfa-setup" onSubmit={submit}>
          <div className="mfa-setup__qr">
            {setup.data ? <div className="qr" dangerouslySetInnerHTML={{ __html: setup.data.qr }} /> : <div className="qr qr--empty" />}
            <small>Или введите ключ вручную:</small>
            <code className="mfa-setup__secret">{setup.data?.secret.replace(/(.{4})/g, '$1 ').trim()}</code>
          </div>
          <div className="stack">
            <ol className="steps">
              <li>Установите приложение-аутентификатор на телефон.</li>
              <li>Отсканируйте QR-код.</li>
              <li>Введите 6 цифр из приложения и пароль от SHADER.</li>
            </ol>
            <CodeInput value={code} onChange={setCode} disabled={busy} label="Код из приложения" />
            <Field label="Пароль от SHADER" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            {(error || setup.error) && <p className="form-error" role="alert">{error || setup.error}</p>}
            <Button type="submit" busy={busy} disabled={code.length < 6 || !password}>
              Включить защиту
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function MfaOff({ onClose, onDone }: { onClose: () => void; onDone: () => Promise<void> }) {
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal title="Выключить двухфакторную защиту" onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await post('/me/mfa/disable', { code, password });
            await onDone();
          } catch (e) {
            setError(errText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="muted">Без второго фактора аккаунт защищает только пароль.</p>
        <Field label="Код из приложения или резервный код" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" autoFocus />
        <Field label="Пароль" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p className="form-error" role="alert">{error}</p>}
        <Button type="submit" variant="danger" busy={busy} disabled={code.length < 6 || !password}>
          Выключить
        </Button>
      </form>
    </Modal>
  );
}

function RecoveryRegen({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  return (
    <Modal title="Резервные коды" onClose={onClose}>
      {codes ? (
        <RecoveryList codes={codes} />
      ) : (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              setCodes((await post<{ recoveryCodes: string[] }>('/me/mfa/recovery', { password })).recoveryCodes);
            } catch (e) {
              setError(errText(e));
            }
          }}
        >
          <p className="muted">Новые коды заменят старые — прежние перестанут работать.</p>
          <Field label="Пароль" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
          {error && <p className="form-error" role="alert">{error}</p>}
          <Button type="submit" disabled={!password}>
            Получить новые коды
          </Button>
        </form>
      )}
    </Modal>
  );
}
