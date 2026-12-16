'use client';

import { Check, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { shToggleSelfRole } from '@/app/actions/shader';
import { ChannelHeader, useServer } from './ServerApp';

type Role = { id: number; name: string; color: string | null };

/** #give-roles: роли, которые участник берёт и снимает сам. Остальные выдают вручную. */
export function RolesChannel({ channelId, roles, mine }: { channelId: number; roles: Role[]; mine: number[] }) {
  const s = useServer();
  const router = useRouter();
  const channel = s.channels.find((c) => c.id === channelId)!;
  const [have, setHave] = useState(new Set(mine));
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const toggle = (id: number) =>
    start(async () => {
      const r = await shToggleSelfRole(s.server.id, id);
      if (!r.ok) return setError(r.error);
      setError('');
      setHave((h) => {
        const n = new Set(h);
        if (r.on) n.add(id);
        else n.delete(id);
        return n;
      });
      router.refresh();
    });
  return (
    <div className="sh-chan">
      <ChannelHeader channel={channel} />
      <div className="sh-roles-page">
        <h2 className="sh-h2">Выберите роли</h2>
        <p className="sh-muted">Нажмите, чтобы взять роль или снять её. Роли с правами — например, «Старший» — выдают модераторы вручную.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="sh-rolepick">
          {roles.map((r) => {
            const on = have.has(r.id);
            return (
              <button key={r.id} type="button" className="sh-rolepick__btn" aria-pressed={on} disabled={pending} onClick={() => toggle(r.id)} style={{ '--role': r.color ?? '#9aa3ad' } as React.CSSProperties}>
                <i aria-hidden="true" />
                <span>{r.name}</span>
                {on ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
              </button>
            );
          })}
          {roles.length === 0 && <p className="sh-muted">Пока нет ролей, которые можно взять самому.</p>}
        </div>
      </div>
    </div>
  );
}
