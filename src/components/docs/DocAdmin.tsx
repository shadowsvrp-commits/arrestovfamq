'use client';

import { Ban, CircleCheckBig, Trash2, Undo2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { deleteDocument, revokeDocument, setExecuted } from '@/app/actions/docs';
import { fmtCode } from '@/lib/docs';

/** Автору — «Исполнено» и «Отозвать», модераторам — ещё и «Удалить из реестра». */
export function DocAdmin({ code, canRevoke, canDelete, executed }: { code: string; canRevoke: boolean; canDelete: boolean; executed: boolean | null }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [err, setErr] = useState('');
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');

  function mark(done: boolean) {
    setErr('');
    start(async () => {
      const res = await setExecuted(code, done, note);
      if (!res.ok) setErr(res.error ?? 'Не получилось');
      else {
        setAsking(false);
        setNote('');
      }
      router.refresh();
    });
  }

  function revoke() {
    if (!window.confirm(`Отозвать документ № ${fmtCode(code)}? Он останется в реестре с пометкой «отозван».`)) return;
    start(async () => {
      const res = await revokeDocument(code);
      if (!res.ok) setErr(res.error ?? 'Не получилось');
      router.refresh();
    });
  }

  function remove() {
    if (!window.confirm(`Удалить документ № ${fmtCode(code)} из реестра совсем? По QR-коду его больше не найдут.`)) return;
    start(async () => {
      const res = await deleteDocument(code);
      if (res.ok) router.replace('/laws/ogp');
      else setErr(res.error ?? 'Не получилось');
    });
  }

  if (!canRevoke && !canDelete) return null;
  return (
    <div className="doc-admin">
      {executed === false && !asking && (
        <button type="button" className="btn btn--accent btn--sm" onClick={() => setAsking(true)} disabled={busy}>
          <CircleCheckBig size={16} /> Исполнено
        </button>
      )}
      {executed === false && asking && (
        <form
          className="doc-admin__done"
          onSubmit={(e) => {
            e.preventDefault();
            mark(true);
          }}
        >
          <input
            className="input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            placeholder="Комментарий, необязательно: кто и когда исполнил"
            aria-label="Комментарий к исполнению"
            autoFocus
          />
          <button type="submit" className="btn btn--accent btn--sm" disabled={busy}>
            <CircleCheckBig size={16} /> {busy ? 'Отмечаю…' : 'Отметить исполненным'}
          </button>
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => setAsking(false)} disabled={busy}>
            Отмена
          </button>
        </form>
      )}
      {executed === true && (
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => mark(false)} disabled={busy}>
          <Undo2 size={16} /> Снять «Исполнено»
        </button>
      )}
      {canRevoke && (
        <button type="button" className="btn btn--ghost btn--sm" onClick={revoke} disabled={busy}>
          <Ban size={16} /> Отозвать
        </button>
      )}
      {canDelete && (
        <button type="button" className="btn btn--danger btn--sm" onClick={remove} disabled={busy}>
          <Trash2 size={16} /> Удалить из реестра
        </button>
      )}
      {err && <p className="form-error">{err}</p>}
    </div>
  );
}
