'use client';

import { Ban, Copy, KeyRound, MailCheck, MailQuestion, Search, ShieldOff, Undo2 } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState, useTransition } from 'react';
import { banUser, resetPassword, setStaffLevel, setUserRole, setVideoAccess, unbanUser } from '@/app/actions/admin';
import { Avatar } from '@/components/Avatar';
import { DiscordIcon } from '@/components/BrandIcons';
import { StaffBadge } from '@/components/StaffBadge';
import type { AccountRow } from '@/lib/queries';
import { ROLE_LABEL, ROLES } from '@/lib/roles';
import { can, maxAssignableStaff, mayGiveRole, outranks, STAFF_LABEL } from '@/lib/staff';

type Me = { id: number; staffLevel: number };
type Filter = 'all' | 'staff' | 'banned' | 'noemail';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'staff', label: 'Админы' },
  { id: 'banned', label: 'Блок' },
  { id: 'noemail', label: 'Без почты' },
];

export function AccountsPanel({ accounts, me }: { accounts: AccountRow[]; me: Me }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return accounts.filter((a) => {
      if (filter === 'staff' && a.staffLevel < 1) return false;
      if (filter === 'banned' && !a.banned) return false;
      if (filter === 'noemail' && a.email) return false;
      return !s || a.nick.toLowerCase().includes(s) || a.email.toLowerCase().includes(s) || !!a.discord?.toLowerCase().includes(s);
    });
  }, [accounts, q, filter]);

  return (
    <section className="panel panel--pad admin-sec" aria-labelledby="acc-title">
      <h2 id="acc-title" className="h-card">Аккаунты и доступ</h2>
      <label className="field">
        <span className="sr-only">Поиск по нику или почте</span>
        <div style={{ position: 'relative' }}>
          <Search size={18} style={{ position: 'absolute', left: 14, top: 15, color: 'var(--muted)' }} aria-hidden="true" />
          <input className="input" style={{ paddingLeft: 42 }} placeholder="Ник, почта или Discord" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </label>
      <div className="code-chips" role="group" aria-label="Фильтр">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" className="code-chip" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      <ul className="list">
        {shown.slice(0, 200).map((a) => (
          <AccountItem key={a.id} a={a} me={me} />
        ))}
        {shown.length === 0 && <li className="muted">Никого не нашли.</li>}
      </ul>
    </section>
  );
}

function AccountItem({ a, me }: { a: AccountRow; me: Me }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const [secret, setSecret] = useState('');
  const [banning, setBanning] = useState(false);
  const [reason, setReason] = useState('');

  const self = a.id === me.id;
  const above = self || outranks(me.staffLevel, a.staffLevel);
  const lvl = me.staffLevel;
  const roleEditable = can(lvl, 'familyRoles') && (self ? lvl >= 7 : above) && mayGiveRole(lvl, a.role);
  const staffEditable = !self && above && can(lvl, 'staffAssign');
  const maxStaff = maxAssignableStaff(lvl);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      setError('');
      const res = await fn();
      if (!res.ok) setError(res.error ?? 'Ошибка');
      else after?.();
    });

  return (
    <li data-banned={a.banned || undefined}>
      <div className="acc-head">
        <Avatar nick={a.nick} role={a.role} src={a.avatar} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <p className="acc-head__nick">
            <Link href={`/u/${a.nick}`} prefetch={false}>{a.nick}</Link>
            {self && <span className="muted"> · это вы</span>}
            <StaffBadge level={a.staffLevel} />
          </p>
          <p className="small muted acc-head__mail">
            {a.email ? (
              <>
                {a.emailVerified ? <MailCheck size={14} aria-label="подтверждена" /> : <MailQuestion size={14} aria-label="не подтверждена" />}
                <span>{a.email}</span>
              </>
            ) : (
              <span>без почты</span>
            )}
            {a.discord && <span className="acc-dc"><DiscordIcon size={13} /> {a.discord}</span>}
            <span>· с {a.createdLabel}</span>
          </p>
          {a.banned && <p className="acc-ban"><Ban size={14} aria-hidden="true" /> Заблокирован: {a.banReason}</p>}
        </div>
      </div>

      <div className="acc-ctrl">
        <label className="acc-ctrl__field">
          <span className="field__label">Семья</span>
          <select
            className="select"
            aria-label={`Роль в семье ${a.nick}`}
            defaultValue={a.role}
            disabled={!roleEditable || pending}
            onChange={(e) => run(() => setUserRole(a.id, e.target.value))}
          >
            {ROLES.map((r) => (
              <option key={r} value={r} disabled={!mayGiveRole(lvl, r)}>{ROLE_LABEL[r]}</option>
            ))}
          </select>
        </label>
        {can(lvl, 'staffAssign') && (
          <label className="acc-ctrl__field">
            <span className="field__label">Админка</span>
            <select
              className="select"
              aria-label={`Уровень админки ${a.nick}`}
              defaultValue={a.staffLevel}
              disabled={!staffEditable || pending}
              onChange={(e) => run(() => setStaffLevel(a.id, Number(e.target.value)))}
            >
              <option value={0}>Нет</option>
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n} value={n} disabled={n > maxStaff}>{n} · {STAFF_LABEL[n]}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="acc-ctrl">
        {can(lvl, 'videoAccess') && (
          <button
            type="button"
            role="switch"
            className="switch"
            aria-checked={a.canPublishVideo}
            disabled={pending || !above}
            onClick={() => run(() => setVideoAccess(a.id, !a.canPublishVideo))}
          >
            <span className="switch__track" aria-hidden="true"><span className="switch__thumb" /></span>
            Видео
          </button>
        )}
        {!self && above && can(lvl, 'resetPassword') && (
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
            <KeyRound size={16} /> Пароль
          </button>
        )}
        {!self && above && can(lvl, 'ban') &&
          (a.banned ? (
            <button type="button" className="btn btn--ghost btn--sm" disabled={pending} onClick={() => run(() => unbanUser(a.id))}>
              <Undo2 size={16} /> Разблокировать
            </button>
          ) : (
            <button type="button" className="btn btn--ghost btn--sm btn--warn" disabled={pending} onClick={() => setBanning((b) => !b)} aria-expanded={banning}>
              <ShieldOff size={16} /> Заблокировать
            </button>
          ))}
      </div>

      {banning && !a.banned && (
        <form
          className="ban-form"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => banUser(a.id, reason), () => setBanning(false));
          }}
        >
          <label className="field">
            <span className="field__label">Причина блокировки</span>
            <input className="input" value={reason} onChange={(e) => setReason(e.target.value)} minLength={3} maxLength={200} required autoFocus placeholder="Например: твинк, обход ЧС" />
          </label>
          <p className="small muted">Аккаунт выйдет со всех устройств, а его почту нельзя будет использовать для нового аккаунта.</p>
          <div className="acc-ctrl">
            <button type="submit" className="btn btn--danger btn--sm" disabled={pending}>
              <Ban size={16} /> Заблокировать {a.nick}
            </button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setBanning(false)}>Отмена</button>
          </div>
        </form>
      )}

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
