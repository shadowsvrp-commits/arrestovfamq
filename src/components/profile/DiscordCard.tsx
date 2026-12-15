'use client';

import { Link2Off, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { unlinkDiscord } from '@/app/actions/profile';
import { DiscordIcon } from '@/components/BrandIcons';

const STATUS: Record<string, { ok: boolean; text: string }> = {
  linked: { ok: true, text: 'Discord привязан' },
  'linked-noavatar': { ok: false, text: 'Discord привязан, но аватар скачать не удалось — загрузите фото вручную' },
  'linked-defaultavatar': { ok: true, text: 'Discord привязан. В Discord стоит стандартная ава — её не переносим' },
  taken: { ok: false, text: 'Этот Discord уже привязан к другому аккаунту' },
  denied: { ok: false, text: 'Привязку отменили на странице Discord' },
  expired: { ok: false, text: 'Ссылка устарела — нажмите кнопку ещё раз' },
  failed: { ok: false, text: 'Discord не ответил, попробуйте ещё раз' },
  off: { ok: false, text: 'Привязка Discord пока не включена администрацией' },
  often: { ok: false, text: 'Слишком часто — подождите несколько минут' },
};

type Props = { linked: { username: string; name: string | null } | null; ready: boolean; status: string | null };

/** Привязка Discord: аву и имя можно подтянуть оттуда одной кнопкой. */
export function DiscordCard({ linked, ready, status }: Props) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [dropped, setDropped] = useState(false);
  const [takeAvatar, setTakeAvatar] = useState(true);
  const [takeName, setTakeName] = useState(true);
  const msg = status && !dropped ? STATUS[status] : undefined;

  return (
    <section className="panel panel--pad email-card discord-card" aria-labelledby="dc-card-title" id="discord">
      <h2 className="h-card" id="dc-card-title">Discord</h2>
      <div className="email-card__now">
        <DiscordIcon size={22} />
        <div style={{ minWidth: 0 }}>
          {linked ? (
            <>
              <p className="email-card__addr">@{linked.username}</p>
              <p className="small muted">{linked.name ? `${linked.name} · привязан` : 'Привязан'}</p>
            </>
          ) : (
            <p className="small">Не привязан</p>
          )}
        </div>
        {linked && (
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            disabled={busy}
            onClick={() => {
              if (!confirm('Отвязать Discord? Фото и имя на сайте останутся.')) return;
              start(async () => {
                await unlinkDiscord();
                setDropped(true);
                router.refresh();
              });
            }}
          >
            <Link2Off size={15} /> Отвязать
          </button>
        )}
      </div>

      {msg && <p role="status" className={msg.ok ? 'form-ok' : 'form-error'}>{msg.text}</p>}

      {ready ? (
        <div className="discord-card__form">
          <p className="small muted">
            Откроется Discord и спросит разрешение. Сайт получит только ник, имя и аватар — без почты, серверов и сообщений.
          </p>
          <div className="discord-card__opts">
            <label className="check">
              <input type="checkbox" checked={takeAvatar} onChange={(e) => setTakeAvatar(e.target.checked)} />
              <span>Взять аватар из Discord</span>
            </label>
            <label className="check">
              <input type="checkbox" checked={takeName} onChange={(e) => setTakeName(e.target.checked)} />
              <span>Взять имя из Discord</span>
            </label>
          </div>
          <div>
            {/* Обычная ссылка: это переход на Discord, а не действие внутри сайта */}
            <a className="btn btn--discord" href={`/api/discord/start?avatar=${takeAvatar ? 1 : 0}&name=${takeName ? 1 : 0}`}>
              {linked ? <RefreshCw size={18} /> : <DiscordIcon size={18} />} {linked ? 'Обновить из Discord' : 'Привязать Discord'}
            </a>
          </div>
        </div>
      ) : (
        !linked && <p className="small muted">Привязка появится, когда администрация включит её в админке.</p>
      )}
    </section>
  );
}
