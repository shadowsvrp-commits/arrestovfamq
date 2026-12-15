'use client';

import { Mail, Save, Send, Trash2 } from 'lucide-react';
import { useActionState, useState, useTransition } from 'react';
import { clearMailSettings, saveMailSettings, sendTestMail } from '@/app/actions/admin';
import type { MailSettings } from '@/lib/email';
import { keepValues } from '@/lib/form-client';

/** Почта, с которой сайт шлёт коды подтверждения. Только Head Admin и выше. */
export function MailForm({ s, secretOk, devMode }: { s: MailSettings; secretOk: boolean; devMode: boolean }) {
  const [state, action, pending] = useActionState(saveMailSettings, undefined);
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const configured = !!(s.host && s.user && s.hasPass);

  return (
    <section className="panel panel--pad admin-sec" aria-labelledby="mail-title">
      <h2 id="mail-title" className="h-card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Mail size={20} aria-hidden="true" /> Почта для кодов
      </h2>
      <p className="small muted">
        Пока почта не настроена, адрес при регистрации обязателен и уникален, но не проверяется кодом. Для Gmail:
        включите двухэтапную проверку, создайте «Пароль приложения» и вставьте его сюда (smtp.gmail.com, порт 465).
        Пароль хранится зашифрованным и обратно не показывается.
      </p>
      {devMode && <p className="notice">Тестовый режим: письма складываются в папку на сервере (MAIL_DEV_DIR).</p>}
      {!secretOk && <p className="notice notice--warn">На сервере не задан APP_SECRET — сохранить пароль почты не получится.</p>}
      <p className="small" style={{ fontWeight: 800 }}>
        Сейчас: {configured ? `настроена (${s.user})` : 'не настроена'}
      </p>
      <form onSubmit={keepValues(action)} className="admin-sec">
        <div className="form-grid">
          <label className="field">
            <span className="field__label">SMTP-сервер</span>
            <input className="input" name="host" defaultValue={s.host || 'smtp.gmail.com'} required maxLength={100} autoComplete="off" />
          </label>
          <label className="field">
            <span className="field__label">Порт</span>
            <select className="select" name="port" defaultValue={String(s.port || 465)}>
              <option value="465">465 (SSL)</option>
              <option value="587">587 (STARTTLS)</option>
              <option value="2525">2525</option>
            </select>
          </label>
          <label className="field">
            <span className="field__label">Логин</span>
            <input className="input" name="user" type="email" defaultValue={s.user} required maxLength={120} autoComplete="off" placeholder="family@gmail.com" />
          </label>
          <label className="field">
            <span className="field__label">Пароль приложения</span>
            <input className="input" name="pass" type="password" maxLength={200} autoComplete="new-password" placeholder={s.hasPass ? 'сохранён — оставьте пустым' : 'xxxx xxxx xxxx xxxx'} required={!s.hasPass} />
          </label>
        </div>
        <label className="field">
          <span className="field__label">От кого</span>
          <input className="input" name="from" defaultValue={s.from} maxLength={160} placeholder="Arrestov <family@gmail.com>" />
        </label>
        <p role="status" className={state?.ok ? 'form-ok' : 'form-error'}>{state?.ok ?? state?.error ?? ''}</p>
        <div className="acc-ctrl">
          <button type="submit" className="btn btn--accent" disabled={pending || !secretOk}>
            <Save size={18} /> Сохранить
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            disabled={busy || (!configured && !devMode)}
            onClick={() =>
              start(async () => {
                const r = await sendTestMail();
                setMsg(r.ok ? { ok: `Письмо ушло на ${r.to}` } : { error: r.error });
              })
            }
          >
            <Send size={17} /> Тестовое письмо себе
          </button>
          {configured && (
            <button
              type="button"
              className="btn btn--ghost"
              disabled={busy}
              onClick={() => {
                if (!confirm('Отключить отправку кодов? Новые почты перестанут проверяться.')) return;
                start(async () => {
                  const r = await clearMailSettings();
                  setMsg(r.ok ? { ok: 'Настройки почты удалены' } : { error: r.error });
                });
              }}
            >
              <Trash2 size={17} /> Отключить
            </button>
          )}
        </div>
        {(msg.ok || msg.error) && <p role="status" className={msg.ok ? 'form-ok' : 'form-error'}>{msg.ok ?? msg.error}</p>}
      </form>
    </section>
  );
}
