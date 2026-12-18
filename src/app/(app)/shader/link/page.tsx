import { Gamepad2, LogOut, Monitor } from 'lucide-react';
import type { Metadata } from 'next';
import { revokeGameDevice } from '@/app/actions/galaxy';
import { GameLinkForm } from '@/components/shader/GameLinkForm';
import { fmtDayTime } from '@/lib/format';
import { gameDevices } from '@/lib/galaxy/server';
import { requireMember } from '@/lib/guard';

export const metadata: Metadata = { title: 'Подключить игру' };

/** Вход в Галактику Phantoms Elite Master: игрок вводит код, который показывает игра. Здесь же — где игра уже подключена. */
export default async function GameLinkPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const me = await requireMember('/shader/link');
  const [{ code }, devices] = await Promise.all([searchParams, gameDevices(me.id)]);
  return (
    <div className="sh-page">
      <header className="sh-page__head">
        <p className="sh-kicker">Phantoms Elite Master · Галактика</p>
        <h1 className="sh-h1">Подключить игру</h1>
        <p className="sh-muted">
          В игре откройте «Галактику» — она покажет код из восьми знаков. Введите его здесь, и игра войдёт под аккаунтом {me.nick}. Пароль в игру вводить не нужно.
        </p>
      </header>
      <section className="sh-card gl-card">
        <GameLinkForm initial={typeof code === 'string' ? code : ''} />
      </section>
      <section className="sh-card gl-card">
        <div className="sec-block__title">
          <Gamepad2 size={18} aria-hidden="true" />
          <h3>Где игра подключена</h3>
          <span className="small muted">{devices.length}</span>
        </div>
        {devices.length === 0 ? (
          <p className="small muted">Пока нигде.</p>
        ) : (
          <ul className="sec-list">
            {devices.map((d) => (
              <li key={d.id} className="sec-item">
                <span className="sec-item__icon" aria-hidden="true"><Monitor size={18} /></span>
                <div className="sec-item__body">
                  <p className="sec-item__name">{d.device}</p>
                  <p className="small muted">подключена {fmtDayTime(d.createdAt)} · в игре {fmtDayTime(d.lastUsed)}</p>
                </div>
                <form action={revokeGameDevice}>
                  <input type="hidden" name="id" value={d.id} />
                  <button type="submit" className="btn btn--ghost btn--sm" aria-label={`Отключить: ${d.device}`}>
                    <LogOut size={15} /> Отключить
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
