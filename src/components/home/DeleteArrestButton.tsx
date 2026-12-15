'use client';

import { Trash2 } from 'lucide-react';
import { useTransition } from 'react';
import { deleteArrest } from '@/app/actions/home';

export function DeleteArrestButton({ arrestId, caseNo }: { arrestId: number; caseNo: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="icon-btn icon-btn--danger"
      style={{ marginLeft: 'auto' }}
      aria-label={`Удалить дело № ${caseNo}`}
      title="Удалить дело"
      disabled={pending}
      onClick={() => {
        if (!confirm(`Удалить дело № ${caseNo}? XP за него пропадёт.`)) return;
        start(async () => {
          const res = await deleteArrest(arrestId);
          if (!res.ok) alert(res.error);
        });
      }}
    >
      <Trash2 size={18} />
    </button>
  );
}
