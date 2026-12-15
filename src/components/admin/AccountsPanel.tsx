'use client';

import { Copy, KeyRound, Search } from 'lucide-react';
import { useMemo, useState, useTransition } from 'react';
import { resetPassword, setUserRole, setVideoAccess } from '@/app/actions/admin';
import { Avatar } from '@/components/Avatar';
import type { AccountRow } from '@/lib/queries';
import { ROLE_LABEL, ROLES } from '@/lib/roles';

export function AccountsPanel({ accounts, meId }: { accounts: AccountRow[]; meId: number }) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? accounts.filter((a) => a.nick.toLowerCase().includes(s)) : accounts;
  }, [accounts, q]);

  return (
    <section className="panel panel--pad admin-sec" aria-labelledby="acc-title">
      <h2 id="acc-title" className="h-card">Аккаунты и роли</h2>
      <label className="field">
        <span className="sr-only">Поиск по нику</span>
        <div style={{ position: 'relative' }}>
          <Search size={18} style={{ position: 'absolute', left: 14, top: 15, color: 'var(--muted)' }} aria-hidden="true" />
          <input className="input" style={{ paddingLeft: 42 }} placeholder="Поиск по нику" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </label>
      <ul className="list">
        {shown.map((a) => (
          <AccountItem key={a.id} a={a} self={a.id === meId} />
        ))}
        {shown.length === 0 && <li className="muted">Никого не нашли.</li>}
      </ul>
    </section>
  );
}

function AccountItem({ a, self }: { a: AccountRow; self: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const [secret, setSecret] = useState('');

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError('');
      const res = await fn();
      if (!res.ok) setError(res.error ?? 'Ошибка');
    });

  return (
    <li>
      <div className="acc-head">
        <Avatar nick={a.nick} role={a.role} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <p style={{ fontWeight: 800, overflowWrap: 'anywhere' }}>{a.nick}{self && <span className="muted"> · это вы</span>}</p>
          <p className="small muted">с {a.createdLabel}</p>
        </div>
      </div>
      <div className="acc-ctrl">
        <select
          className="select"
          aria-label={`Роль ${a.nick}`}
          defaultValue={a.role}
          disabled={self || pending}
          onChange={(e) => run(() => setUserRole(a.id, e.target.value))}
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>{ROLE_LABEL[r]}</option>
          ))}
        </select>
        <button
          type="button"
          role="switch"
          className="switch"
          aria-checked={a.canPublishVideo}
          disabled={pending}
          onClick={() => run(() => setVideoAccess(a.id, !a.canPublishVideo))}
        >
          <span className="switch__track" aria-hidden="true"><span className="switch__thumb" /></span>
          Видео
        </button>
        {!self && (
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            disabled={pending}
            onClick={() => {
              if (!confirm(`Сбросить пароль ${a.nick}? Все входы аккаунта будут завершены.`)) return;
              start(async () => {
                const res = await resetPassword(a.id);
                if (res.ok) setSecret(res.password);
                else setError(res.error);
              });
            }}
          >
            <KeyRound size={16} /> Сбросить пароль
          </button>
        )}
      </div>
      {secret && (
        <div className="secret">
          <span className="small" style={{ fontWeight: 800 }}>Новый пароль:</span>
          <code>{secret}</code>
          <button type="button" className="icon-btn" style={{ width: 36, height: 36 }} aria-label="Скопировать пароль" onClick={() => navigator.clipboard?.writeText(secret)}>
            <Copy size={16} />
          </button>
          <span className="small muted">Передайте лично. Больше он не покажется.</span>
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </li>
  );
}
