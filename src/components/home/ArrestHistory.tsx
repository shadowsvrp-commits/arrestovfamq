import { Clock, FolderOpen, HandFist, IdCard, MapPin, UserRound } from 'lucide-react';
import type { ArrestItem } from '@/lib/types';
import { CaseShot } from './CaseShot';
import { DeleteArrestButton } from './DeleteArrestButton';
import { RespectButton } from './RespectButton';

type Props = { items: ArrestItem[]; logged: boolean; isAdmin: boolean };

export function ArrestHistory({ items, logged, isAdmin }: Props) {
  if (items.length === 0) {
    return (
      <div className="panel empty">
        <FolderOpen size={32} aria-hidden="true" />
        <p style={{ fontWeight: 800 }}>Пока никого не посадили.</p>
      </div>
    );
  }
  return (
    <ul className="history">
      {items.map((a, i) => (
        <li key={a.id} className="panel case">
          <CaseShot
            src={a.imageUrl}
            caseNo={a.caseNo}
            eager={i < 3}
            caption={[a.suspect, a.reason, `${a.server} · статик ${a.staticId}`].filter(Boolean).join(' · ')}
          />
          <div className="case__body">
            <p className="case__who">{a.suspect ?? `Статик ${a.staticId}`}</p>
            {a.reason && <p className="case__how">{a.reason}</p>}
            <div className="case__meta">
              {a.suspect && <span><IdCard size={14} aria-hidden="true" />Статик {a.staticId}</span>}
              <span><MapPin size={14} aria-hidden="true" />{a.server}</span>
              <span><Clock size={14} aria-hidden="true" /><time dateTime={a.at}>{a.timeLabel}</time></span>
              <span data-role={a.officerRole ?? undefined}>
                <UserRound size={14} aria-hidden="true" />
                <span style={{ color: 'var(--rc, var(--muted))' }}>{a.officerNick ?? 'Удалённый аккаунт'}</span>
              </span>
            </div>
            <div className="case__foot">
              {logged ? (
                <RespectButton arrestId={a.id} count={a.respects} mine={a.mine} />
              ) : (
                <span className="respect respect--static"><HandFist size={18} aria-hidden="true" /> Респект · {a.respects}</span>
              )}
              {isAdmin && <DeleteArrestButton arrestId={a.id} caseNo={a.caseNo} />}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
