'use client';

import { Ban, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { deleteDocument, revokeDocument } from '@/app/actions/docs';
import { fmtCode } from '@/lib/docs';

/** Автору — «Отозвать», модераторам — ещё и «Удалить из реестра». */
export function DocAdmin({ code, canRevoke, canDelete }: { code: string; canRevoke: boolean; canDelete: boolean }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [err, setErr] = useState('');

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
