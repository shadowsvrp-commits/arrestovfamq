'use client';

import { Check, UserPlus } from 'lucide-react';
import { useOptimistic, useState, useTransition } from 'react';
import { toggleAttend } from '@/app/actions/home';

export function AttendButton({ eventId, going, open }: { eventId: number; going: boolean; open: boolean }) {
  const [optimistic, setOptimistic] = useOptimistic(going);
  const [pending, start] = useTransition();
  const [error, setError] = useState('');

  if (!open) return <p className="muted" style={{ fontWeight: 800 }}>Отметки закрыты</p>;

  return (
    <>
      <button
        type="button"
        className={`btn btn--block ${optimistic ? 'btn--outline' : 'btn--accent'}`}
        aria-pressed={optimistic}
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError('');
            setOptimistic(!optimistic);
            const res = await toggleAttend(eventId);
            if (!res.ok) setError(res.error);
          })
        }
      >
        {optimistic ? <Check size={18} /> : <UserPlus size={18} />}
        {optimistic ? 'Я иду · отменить' : 'Я буду'}
      </button>
      {error && <p className="form-error" role="alert">{error}</p>}
    </>
  );
}
