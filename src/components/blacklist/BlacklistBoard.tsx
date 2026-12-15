'use client';

import { Ban, Check, ExternalLink, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { deleteBlacklist, saveBlacklist } from '@/app/actions/blacklist';
import { norm } from '@/lib/law-search';
import type { BlacklistEntry } from '@/lib/queries';
import { SERVERS } from '@/lib/servers';
import { keepValues } from '@/lib/form-client';

type Props = {
  entries: BlacklistEntry[];
  /** Текущая вкладка: сервер или null — все сервера. */
  server: string | null;
  canAdd: boolean;
  canDelete: boolean;
};

type Edit = { key: number; entry: BlacklistEntry | null };

export function BlacklistBoard({ entries, server, canAdd, canDelete }: Props) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Edit | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState('');

  const shown = useMemo(() => {
    const s = norm(q.trim());
    if (!s) return entries;
    return entries.filter((e) => norm(`${e.name} ${e.staticId ?? ''} ${e.reason} ${e.server}`).includes(s));
  }, [entries, q]);

  return (
    <div className="bl">
      <div className="bl__bar">
        <label className="search">
          <span className="sr-only">Поиск по имени, статику или причине</span>
          <Search size={18} className="search__icon" aria-hidden="true" />
          <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Имя, статик или причина" autoComplete="off" />
          {q && (
            <button type="button" className="search__clear" aria-label="Очистить" onClick={() => setQ('')}>
              <X size={18} />
            </button>
          )}
        </label>
        {canAdd && (
          <button type="button" className="btn btn--accent" onClick={() => setEdit({ key: Date.now(), entry: null })}>
            <Plus size={18} /> Внести в ЧС
          </button>
        )}
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}

      {shown.length === 0 ? (
        <div className="panel panel--pad empty">
          <Ban size={28} aria-hidden="true" />
          <p>{q ? 'Никого не нашли.' : server ? `ЧС сервера ${server} пуст.` : 'ЧС пуст.'}</p>
        </div>
      ) : (
        <ul className="bl__list" aria-label="Чёрный список">
          {shown.map((e) => (
            <li key={e.id} className="panel bl-card">
              <div className="bl-card__head">
                <span className="bl-card__stamp" aria-hidden="true">ЧС</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <p className="bl-card__name">{e.name}</p>
                  <p className="small muted bl-card__meta">
                    {e.staticId && <span className="mono">#{e.staticId}</span>}
                    {!server && <span className="bl-card__server">{e.server}</span>}
                  </p>
                </div>
                {(canAdd || canDelete) && (
                  <div className="bl-card__tools">
                    {canAdd && (
                      <button type="button" className="icon-btn" aria-label={`Изменить запись ${e.name}`} onClick={() => setEdit({ key: Date.now(), entry: e })}>
                        <Pencil size={16} />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        className="icon-btn icon-btn--danger"
                        aria-label={`Убрать ${e.name} из ЧС`}
                        disabled={pending}
                        onClick={() => {
                          if (!confirm(`Убрать ${e.name} из ЧС (${e.server})?`)) return;
                          start(async () => {
                            setError('');
                            const r = await deleteBlacklist(e.id);
                            if (!r.ok) setError(r.error ?? 'Ошибка');
                            router.refresh();
                          });
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                )}
              </div>
              <p className="bl-card__reason">{e.reason}</p>
              <div className="bl-card__foot small muted">
                {e.proofUrl && (
                  <a className="ulink" href={e.proofUrl} target="_blank" rel="noopener noreferrer nofollow">
                    <ExternalLink size={14} aria-hidden="true" /> Доказательства
                  </a>
                )}
                <span>
                  {e.addedBy ? (
                    <>внёс <Link className="ulink" href={`/u/${e.addedBy}`} prefetch={false}>{e.addedBy}</Link>, </>
                  ) : null}
                  {e.date}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}

      {edit && (
        <EntryDialog
          key={edit.key}
          entry={edit.entry}
          server={server}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

function EntryDialog({
  entry,
  server,
  onClose,
  onSaved,
}: {
  entry: BlacklistEntry | null;
  server: string | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState(saveBlacklist, undefined);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  useEffect(() => {
    if (state?.ok) onSaved();
  }, [state, onSaved]);

  return (
    <dialog ref={ref} className="dialog" aria-label={entry ? `Изменить ${entry.name}` : 'Внести в ЧС'} onClose={onClose}>
      <div className="dialog__head">
        <h2 className="h-card">{entry ? 'Изменить запись' : 'Внести в ЧС'}</h2>
        <button type="button" className="icon-btn" aria-label="Закрыть" onClick={() => ref.current?.close()}>
          <X size={18} />
        </button>
      </div>
      <form onSubmit={keepValues(action)} className="dialog__body">
        {entry && <input type="hidden" name="id" value={entry.id} />}
        <label className="field">
          <span className="field__label">Сервер</span>
          <select className="select" name="server" defaultValue={entry?.server ?? server ?? ''} required>
            <option value="" disabled>Выберите сервер</option>
            {SERVERS.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>
        <div className="row-2">
          <label className="field">
            <span className="field__label">Имя в игре</span>
            <input className="input" name="name" required minLength={2} maxLength={40} defaultValue={entry?.name ?? ''} placeholder="Ivan Ivanov" autoComplete="off" />
          </label>
          <label className="field">
            <span className="field__label">Статик</span>
            <input className="input mono" name="static_id" maxLength={7} inputMode="numeric" pattern="\d{1,7}" defaultValue={entry?.staticId ?? ''} placeholder="12345" autoComplete="off" />
          </label>
        </div>
        <label className="field">
          <span className="field__label">Причина</span>
          <textarea className="textarea" name="reason" required minLength={2} maxLength={300} rows={3} defaultValue={entry?.reason ?? ''} placeholder="Слив информации, крыса, обман на деньги…" />
        </label>
        <label className="field">
          <span className="field__label">Доказательства (ссылка)</span>
          <input className="input" name="proof" type="url" inputMode="url" maxLength={300} defaultValue={entry?.proofUrl ?? ''} placeholder="https://imgur.com/… или ссылка на ролик" />
        </label>
        <p className="form-error" role="alert">{state?.error ?? ''}</p>
        <div className="dialog__actions">
          <button type="submit" className="btn btn--accent" disabled={pending}>
            <Check size={18} /> {pending ? 'Сохраняю…' : entry ? 'Сохранить' : 'Внести'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
