'use client';

import { HandFist } from 'lucide-react';
import { useOptimistic, useTransition } from 'react';
import { toggleRespect } from '@/app/actions/home';

export function RespectButton({ arrestId, count, mine }: { arrestId: number; count: number; mine: boolean }) {
  const [state, setState] = useOptimistic({ count, mine });
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="respect"
      aria-pressed={state.mine}
      aria-label={`Респект, сейчас ${state.count}`}
      disabled={pending}
      onClick={() =>
        start(async () => {
          setState({ mine: !state.mine, count: state.count + (state.mine ? -1 : 1) });
          await toggleRespect(arrestId);
        })
      }
    >
      <HandFist size={18} /> Респект · {state.count}
    </button>
  );
}
