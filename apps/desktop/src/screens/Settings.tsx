import { Bell, Brush, Info, Lock, Palette, ShieldCheck, UserRound } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { ApiError, apiBase, get, patch, post, setApiBase } from '../lib/api';
import { APP_VERSION, inTauri, SITE_URL } from '../lib/platform';
import { setPrefs, usePrefs } from '../lib/prefs';
import { useSession, type SettingsTab } from '../lib/session';
import { THEME_LABEL, THEMES, type CodeStart, type Me, type Privacy } from '../lib/types';
import { Button, CodeInput, Field, Modal, Toggle, toast, useAsync } from '../ui/kit';
import { ProfileEditor } from './ProfileEditor';
import { Security } from './Security';

const TABS: { id: SettingsTab; label: string; Icon: typeof Lock }[] = [
  { id: 'account', label: 'Аккаунт', Icon: UserRound },
  { id: 'security', label: 'Безопасность', Icon: ShieldCheck },
  { id: 'profile', label: 'Профиль', Icon: Brush },
  { id: 'appearance', label: 'Оформление', Icon: Palette },
  { id: 'privacy', label: 'Приватность', Icon: Lock },
  { id: 'notifications', label: 'Уведомления', Icon: Bell },
  { id: 'about', label: 'О приложении', Icon: Info },
];

export const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'Не получилось. Попробуйте ещё раз.');

export function SettingsScreen({ tab }: { tab: SettingsTab }) {
  const { go } = useSession();
  return (
    <div className="settings">
      <nav className="settings__nav" aria-label="Настройки">
        <h1>Настройки</h1>
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => go({ name: 'settings', tab: id })}>
            <Icon size={17} aria-hidden="true" /> {label}
          </button>
        ))}
      </nav>
      <section className="settings__body">
        {tab === 'account' && <Account />}
        {tab === 'security' && <Security />}
        {tab === 'profile' && <ProfileEditor />}
        {tab === 'appearance' && <Appearance />}
        {tab === 'privacy' && <PrivacyTab />}
        {tab === 'notifications' && <Notifications />}
        {tab === 'about' && <About />}
      </section>
    </div>
  );
}

function Account() {
  const { me, setMe } = useSession();
  const [modal, setModal] = useState<null | 'password' | 'email' | 'phone' | 'delete' | { remove: 'email' | 'phone' }>(null);
  return (
    <div className="stack">
      <h2 className="h2">Аккаунт</h2>
      <div className="card rows">
        <div className="row">
          <div>
            <b>Имя пользователя</b>
            <small>@{me.username} — по нему вас находят. Сменить можно будет позже.</small>
          </div>
        </div>
        <div className="row">
          <div>
            <b>Почта</b>
            <small>{me.email ? `${me.email}${me.emailVerified ? ' · подтверждена' : ''}` : 'Не привязана'}</small>
          </div>
          <div className="row__actions">
            {me.email && me.phone && (
              <Button variant="quiet" onClick={() => setModal({ remove: 'email' })}>
                Отвязать
              </Button>
            )}
            <Button variant="ghost" onClick={() => setModal('email')}>
              {me.email ? 'Изменить' : 'Добавить'}
            </Button>
          </div>
        </div>
        <div className="row">
          <div>
            <b>Телефон</b>
            <small>{me.phone ? `${me.phone}${me.phoneVerified ? ' · подтверждён' : ''}` : 'Не привязан — второй способ связи поможет вернуть доступ'}</small>
          </div>
          <div className="row__actions">
            {me.email && me.phone && (
              <Button variant="quiet" onClick={() => setModal({ remove: 'phone' })}>
                Отвязать
              </Button>
            )}
            <Button variant="ghost" onClick={() => setModal('phone')}>
              {me.phone ? 'Изменить' : 'Добавить'}
            </Button>
          </div>
        </div>
        <div className="row">
          <div>
            <b>Пароль</b>
            <small>После смены остальные устройства выйдут из аккаунта.</small>
          </div>
          <Button variant="ghost" onClick={() => setModal('password')}>
            Сменить пароль
          </Button>
        </div>
      </div>
      <div className="card rows card--danger">
        <div className="row">
          <div>
            <b>Удалить аккаунт</b>
            <small>Профиль, картинки, сеансы и история входов будут стёрты сразу и навсегда. Имя пользователя освободится.</small>
          </div>
          <Button variant="danger" onClick={() => setModal('delete')}>
            Удалить…
          </Button>
        </div>
      </div>
      {modal === 'password' && <PasswordModal onClose={() => setModal(null)} />}
      {modal === 'delete' && <DeleteAccountModal onClose={() => setModal(null)} />}
      {(modal === 'email' || modal === 'phone') && (
        <ContactModal
          kind={modal}
          onClose={() => setModal(null)}
          onDone={(m) => {
            setMe(m);
            setModal(null);
            toast(modal === 'email' ? 'Почта сохранена' : 'Телефон сохранён');
          }}
        />
      )}
      {modal && typeof modal === 'object' && (
        <RemoveContactModal
          kind={modal.remove}
          onClose={() => setModal(null)}
          onDone={(m) => {
            setMe(m);
            setModal(null);
          }}
        />
      )}
    </div>
  );
}

function DeleteAccountModal({ onClose }: { onClose: () => void }) {
  const { me, logout } = useSession();
  const [f, setF] = useState({ password: '', code: '', sure: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await post('/me/delete', { password: f.password, code: me.security.mfa ? f.code : undefined });
      toast('Аккаунт удалён');
      await logout();
    } catch (e) {
      setError(errText(e));
      setBusy(false);
    }
  }
  return (
    <Modal title="Удалить аккаунт" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <p className="muted">
          Аккаунт <b>@{me.username}</b> исчезнет вместе с профилем, аватаром, баннером, устройствами и историей входов. Вернуть его будет нельзя.
        </p>
        <Field label="Пароль" type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoFocus />
        {me.security.mfa && <Field label="Код из приложения или резервный код" autoComplete="one-time-code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} />}
        <Toggle label="Понимаю, что удаление нельзя отменить" checked={f.sure} onChange={(v) => setF({ ...f, sure: v })} />
        {error && <p className="form-error" role="alert">{error}</p>}
        <Button type="submit" variant="danger" busy={busy} disabled={!f.sure || !f.password || (me.security.mfa && f.code.length < 6)}>
          Удалить навсегда
        </Button>
      </form>
    </Modal>
  );
}

function PasswordModal({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ current: '', next: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await post<{ closedSessions: number }>('/me/password', f);
      toast(r.closedSessions ? `Пароль изменён. Завершено сеансов: ${r.closedSessions}` : 'Пароль изменён');
      onClose();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Смена пароля" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <Field label="Текущий пароль" type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoFocus />
        <Field label="Новый пароль" type="password" autoComplete="new-password" hint="От 8 символов. Не используйте пароль от других сайтов." value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} />
        {error && <p className="form-error" role="alert">{error}</p>}
        <Button type="submit" busy={busy} disabled={!f.current || f.next.length < 8}>
          Сменить пароль
        </Button>
      </form>
    </Modal>
  );
}

function ContactModal({ kind, onClose, onDone }: { kind: 'email' | 'phone'; onClose: () => void; onDone: (m: Me) => void }) {
  const [value, setValue] = useState('');
  const [password, setPassword] = useState('');
  const [flow, setFlow] = useState<CodeStart | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function act(fn: () => Promise<void>) {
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
    <Modal title={kind === 'email' ? 'Почта' : 'Телефон'} onClose={onClose}>
      {!flow ? (
        <form className="stack" onSubmit={(e) => (e.preventDefault(), void act(async () => setFlow(await post<CodeStart>('/me/contact', { value, password }))))}>
          <Field label={kind === 'email' ? 'Новая почта' : 'Номер телефона'} type={kind === 'email' ? 'email' : 'tel'} placeholder={kind === 'phone' ? '+7 900 000-00-00' : 'name@mail.ru'} value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
          <Field label="Текущий пароль" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <p className="form-error" role="alert">{error}</p>}
          <Button type="submit" busy={busy} disabled={!value || !password}>
            Отправить код
          </Button>
        </form>
      ) : (
        <form className="stack" onSubmit={(e) => (e.preventDefault(), void act(async () => onDone(await post<Me>('/me/contact/verify', { ticket: flow.ticket, code }))))}>
          <p className="muted">Код отправлен на {flow.sentTo}.</p>
          <CodeInput value={code} onChange={setCode} disabled={busy} />
          {error && <p className="form-error" role="alert">{error}</p>}
          <Button type="submit" busy={busy} disabled={code.length < 6}>
            Подтвердить
          </Button>
        </form>
      )}
    </Modal>
  );
}

function RemoveContactModal({ kind, onClose, onDone }: { kind: 'email' | 'phone'; onClose: () => void; onDone: (m: Me) => void }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <Modal title={kind === 'email' ? 'Отвязать почту' : 'Отвязать телефон'} onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            onDone(await post<Me>('/me/contact/remove', { kind, password }));
            toast('Отвязано');
          } catch (e) {
            setError(errText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Текущий пароль" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        {error && <p className="form-error" role="alert">{error}</p>}
        <Button type="submit" variant="danger" busy={busy} disabled={!password}>
          Отвязать
        </Button>
      </form>
    </Modal>
  );
}

function Appearance() {
  const prefs = usePrefs();
  return (
    <div className="stack">
      <h2 className="h2">Оформление</h2>
      <div className="card stack">
        <b>Тема приложения</b>
        <div className="themes" role="radiogroup" aria-label="Тема">
          {THEMES.map((t) => (
            <button key={t} type="button" role="radio" aria-checked={prefs.theme === t} className="theme-swatch" data-theme={t} onClick={() => setPrefs({ theme: t })}>
              <span className="theme-swatch__dot" />
              {THEME_LABEL[t]}
            </button>
          ))}
        </div>
      </div>
      <div className="card stack">
        <b>Производительность</b>
        <Toggle
          label="Режим экономии ресурсов"
          hint="Без анимаций, размытия и декоративной графики. Удобно на слабых компьютерах и во время звонков."
          checked={prefs.effects === 'off'}
          onChange={(v) => setPrefs({ effects: v ? 'off' : 'auto' })}
        />
        <Toggle label="Заставка при запуске" hint="Знак SHADER на секунду при открытии приложения." checked={prefs.splash} onChange={(v) => setPrefs({ splash: v })} />
      </div>
    </div>
  );
}

function PrivacyTab() {
  const { me, setMe } = useSession();
  const pv = me.profile.privacy ?? {};
  async function set(k: keyof Privacy, v: boolean) {
    try {
      setMe(await patch<Me>('/me/profile', { privacy: { ...pv, [k]: v } }));
    } catch (e) {
      toast(errText(e), 'error');
    }
  }
  return (
    <div className="stack">
      <h2 className="h2">Приватность</h2>
      <p className="muted">Что видят другие на вашей странице. Вы всегда видите всё.</p>
      <div className="card stack">
        <Toggle label="Скрыть статус активности" hint="Другие не увидят, в сети ли вы и чем заняты." checked={!!pv.hideActivity} onChange={(v) => set('hideActivity', v)} />
        <Toggle label="Скрыть ссылки" checked={!!pv.hideLinks} onChange={(v) => set('hideLinks', v)} />
        <Toggle label="Скрыть значки" checked={!!pv.hideBadges} onChange={(v) => set('hideBadges', v)} />
        <Toggle label="Скрыть дату регистрации" checked={!!pv.hideJoined} onChange={(v) => set('hideJoined', v)} />
        <Toggle label="Скрыть сообщества" hint="Заработает вместе с сообществами в 0.3." checked={!!pv.hideCommunities} onChange={(v) => set('hideCommunities', v)} />
      </div>
    </div>
  );
}

type Notice = { id: number; kind: string; title: string; body: string; at: string; read: boolean };
function Notifications() {
  const { data } = useAsync((s) => get<{ unread: number; items: Notice[] }>('/me/notifications', s), []);
  return (
    <div className="stack">
      <h2 className="h2">Уведомления</h2>
      <p className="muted">Важное о безопасности приходит сюда и на вашу почту или телефон. Настройки для сообществ и чатов появятся вместе с ними.</p>
      <div className="card rows">
        {!data?.items.length && <p className="muted">Пока пусто</p>}
        {data?.items.map((n) => (
          <div key={n.id} className="row">
            <div>
              <b>{n.title}</b>
              <small>{n.body}</small>
            </div>
            <time className="muted small">{new Date(n.at).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}</time>
          </div>
        ))}
      </div>
    </div>
  );
}

function About() {
  const [api, setApi] = useState(apiBase());
  const { data } = useAsync((s) => get<{ version: string }>('/health', s), []);
  return (
    <div className="stack">
      <h2 className="h2">О приложении</h2>
      <div className="card rows">
        <div className="row">
          <div>
            <b>SHADER {APP_VERSION}</b>
            <small>{inTauri ? 'Приложение для компьютера' : 'Веб-версия для разработки'} · сервер {data?.version ?? '…'}</small>
          </div>
        </div>
        <div className="row">
          <div>
            <b>Сайт и поддержка</b>
            <small>Новости, инструкции и история обновлений</small>
          </div>
          <a className="btn btn--ghost" href={SITE_URL} target="_blank" rel="noreferrer">
            Открыть сайт
          </a>
        </div>
      </div>
      <details className="card">
        <summary>Для разработчиков: адрес сервера</summary>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            setApiBase(api || null);
            toast('Адрес сервера сохранён. Перезапустите приложение.');
          }}
        >
          <Field label="Адрес API" value={api} onChange={(e) => setApi(e.target.value)} hint="Пусто — адрес по умолчанию." />
          <Button type="submit" variant="ghost">
            Сохранить
          </Button>
        </form>
      </details>
    </div>
  );
}

