import { ChevronRight, X } from 'lucide-react';
import { forgetAccount, switchAccount } from '@/app/actions/auth';
import type { SavedAccount } from '@/lib/auth';
import { Avatar } from './Avatar';
import { RolePill } from './RolePill';

/** Аккаунты, сохранённые на этом устройстве: вход в один клик, без пароля. */
export function SavedAccounts({ accounts, next = '/' }: { accounts: SavedAccount[]; next?: string }) {
  return (
    <ul className="saved">
      {accounts.map((a) => (
        <li key={a.id} className="saved__row">
          <form action={switchAccount} className="saved__main">
            <input type="hidden" name="userId" value={a.id} />
            <input type="hidden" name="next" value={next} />
            <button type="submit" className="saved__btn" aria-label={`Войти как ${a.nick}`}>
              <Avatar nick={a.nick} role={a.role} size={40} />
              <span className="saved__text">
                <span className="saved__nick">{a.nick}</span>
                <span className="saved__sub">
                  <RolePill role={a.role} />
                  <span className="small muted" style={{ fontWeight: 800 }}>ур. {a.level}</span>
                </span>
              </span>
              <ChevronRight size={18} className="saved__go" aria-hidden="true" />
            </button>
          </form>
          <form action={forgetAccount}>
            <input type="hidden" name="userId" value={a.id} />
            <button type="submit" className="icon-btn saved__forget" aria-label={`Убрать ${a.nick} с этого устройства`} title="Убрать с устройства">
              <X size={16} />
            </button>
          </form>
        </li>
      ))}
    </ul>
  );
}
