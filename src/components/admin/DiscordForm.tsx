'use client';

import { Copy, Save, Trash2 } from 'lucide-react';
import { useActionState, useState, useTransition } from 'react';
import { clearDiscordSettings, saveDiscordSettings } from '@/app/actions/admin';
import { DiscordIcon } from '@/components/BrandIcons';
import { keepValues } from '@/lib/form-client';

/** Приложение Discord для привязки аккаунтов. Только Head Admin и выше. */
export function DiscordForm({ clientId, hasSecret, redirect, secretOk }: { clientId: string; hasSecret: boolean; redirect: string; secretOk: boolean }) {
  const [state, action, pending] = useActionState(saveDiscordSettings, undefined);
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState('');
  const configured = !!clientId && hasSecret;

  return (
    <section className="panel panel--pad admin-sec" aria-labelledby="dc-title">
      <h2 id="dc-title" className="h-card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <DiscordIcon /> Привязка Discord
      </h2>
      <ol className="small muted steps">
        <li>Откройте <b>discord.com/developers/applications</b> → New Application (название, например, Arrestov).</li>
        <li>Раздел <b>OAuth2</b> → Redirects → Add Redirect → вставьте адрес ниже и сохраните.</li>
        <li>Там же скопируйте <b>Client ID</b> и нажмите Reset Secret, чтобы получить <b>Client Secret</b>. Вставьте оба сюда.</li>
      </ol>
      <div className="copy-line">
        <code>{redirect}</code>
        <button type="button" className="icon-btn" aria-label="Скопировать адрес" onClick={() => navigator.clipboard?.writeText(redirect)}>
          <Copy size={16} />
        </button>
      </div>
      {!secretOk && <p className="notice notice--warn">На сервере не задан APP_SECRET — сохранить секрет не получится.</p>}
      <p className="small" style={{ fontWeight: 800 }}>Сейчас: {configured ? `включена (Client ID ${clientId})` : 'выключена'}</p>
      <form onSubmit={keepValues(action)} className="admin-sec">
        <div className="form-grid">
          <label className="field">
            <span className="field__label">Client ID</span>
            <input className="input mono" name="client_id" defaultValue={clientId} inputMode="numeric" required maxLength={25} autoComplete="off" />
          </label>
          <label className="field">
            <span className="field__label">Client Secret</span>
            <input className="input" name="client_secret" type="password" maxLength={200} autoComplete="new-password" placeholder={hasSecret ? 'сохранён — оставьте пустым' : ''} required={!hasSecret} />
          </label>
        </div>
        <p role="status" className={state?.ok ? 'form-ok' : 'form-error'}>{state?.ok ?? state?.error ?? ''}</p>
        <div className="acc-ctrl">
          <button type="submit" className="btn btn--accent" disabled={pending || !secretOk}>
            <Save size={18} /> Сохранить
          </button>
          {configured && (
            <button
              type="button"
              className="btn btn--ghost"
              disabled={busy}
              onClick={() => {
                if (!confirm('Выключить привязку Discord? Уже привязанные аккаунты останутся привязанными.')) return;
                start(async () => {
                  const r = await clearDiscordSettings();
                  setMsg(r.ok ? 'Привязка выключена' : r.error);
                });
              }}
            >
              <Trash2 size={17} /> Выключить
            </button>
          )}
        </div>
        {msg && <p role="status" className="small">{msg}</p>}
      </form>
    </section>
  );
}
