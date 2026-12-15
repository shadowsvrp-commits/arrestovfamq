'use client';

import { ChevronDown, ChevronUp, ExternalLink, Film, Play, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState, useTransition } from 'react';
import { deleteVideo } from '@/app/actions/video';
import { TikTokIcon, YouTubeIcon } from '@/components/BrandIcons';
import type { VideoItem } from '@/lib/types';

type Filter = 'all' | 'short' | 'video';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'short', label: 'Шортсы' },
  { id: 'video', label: 'Видео' },
];

const hideBroken = (e: React.SyntheticEvent<HTMLImageElement>) => {
  e.currentTarget.style.display = 'none';
};

function PlatformTag({ v }: { v: VideoItem }) {
  return (
    <span className="thumb__tag">
      {v.platform === 'youtube' ? <YouTubeIcon size={13} /> : <TikTokIcon size={13} />}
      {v.kind === 'short' ? 'Шортс' : 'Видео'}
    </span>
  );
}

function DeleteVideo({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="icon-btn icon-btn--danger"
      style={{ width: 36, height: 36 }}
      aria-label="Удалить ролик"
      disabled={pending}
      onClick={() => {
        if (!confirm('Удалить ролик? XP за него пропадёт.')) return;
        start(async () => {
          const res = await deleteVideo(id);
          if (!res.ok) alert(res.error);
        });
      }}
    >
      <Trash2 size={16} />
    </button>
  );
}

export function VideoBoard({ videos }: { videos: VideoItem[] }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [reelAt, setReelAt] = useState<number | null>(null);
  const shorts = videos.filter((v) => v.kind === 'short');
  const longs = videos.filter((v) => v.kind === 'video');

  return (
    <>
      <div className="seg" role="group" aria-label="Фильтр">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>

      {videos.length === 0 && (
        <div className="panel empty">
          <Film size={32} aria-hidden="true" />
          <p style={{ fontWeight: 800 }}>Роликов пока нет.</p>
        </div>
      )}

      {filter !== 'video' && shorts.length > 0 && (
        <section className="page" style={{ gap: 12 }} aria-labelledby="shorts-title">
          <h2 id="shorts-title" className="h-sec">Шортсы</h2>
          <div className="shorts">
            {shorts.map((v, i) => (
              <div key={v.id} className="short">
                <button type="button" className="thumb thumb--short" onClick={() => setReelAt(i)} aria-label={`Смотреть: ${v.title}`} style={{ padding: 0 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {v.thumb && <img src={v.thumb} alt="" loading="lazy" onError={hideBroken} />}
                  {!v.thumb && <TikTokIcon size={48} className="muted" />}
                  <PlatformTag v={v} />
                  <span className="thumb__play" style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)' }}>
                    <Play size={24} fill="currentColor" />
                  </span>
                </button>
                <p className="vtitle">{v.title}</p>
                <div className="vmeta">
                  <span>{v.authorNick ?? '—'}</span>
                  {v.canDelete && <DeleteVideo id={v.id} />}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {filter !== 'short' && longs.length > 0 && (
        <section className="page" style={{ gap: 12 }} aria-labelledby="videos-title">
          <h2 id="videos-title" className="h-sec">Видео</h2>
          <ul className="videos">
            {longs.map((v) => (
              <li key={v.id} className="panel vcard">
                <InlinePlayer v={v} />
                <div className="vcard__body">
                  <p className="vtitle">{v.title}</p>
                  <div className="vmeta">
                    <span>{v.authorNick ?? '—'}</span>
                    {v.canDelete && <DeleteVideo id={v.id} />}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {filter === 'short' && shorts.length === 0 && videos.length > 0 && <p className="muted">Шортсов пока нет.</p>}
      {filter === 'video' && longs.length === 0 && videos.length > 0 && <p className="muted">Видео пока нет.</p>}

      {reelAt !== null && <Reel items={shorts} start={reelAt} onClose={() => setReelAt(null)} />}
    </>
  );
}

/** Обычное видео: превью, по нажатию — плеер на месте. */
function InlinePlayer({ v }: { v: VideoItem }) {
  const [playing, setPlaying] = useState(false);
  if (playing && v.embed) {
    return (
      <div className="thumb thumb--video">
        <iframe src={v.embed} title={v.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
      </div>
    );
  }
  const inner = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {v.thumb && <img src={v.thumb} alt="" loading="lazy" onError={hideBroken} />}
      <PlatformTag v={v} />
      <span className="thumb__play">{v.embed ? <Play size={24} fill="currentColor" /> : <ExternalLink size={22} />}</span>
    </>
  );
  return v.embed ? (
    <button type="button" className="thumb thumb--video" style={{ padding: 0, border: 0 }} onClick={() => setPlaying(true)} aria-label={`Смотреть: ${v.title}`}>
      {inner}
    </button>
  ) : (
    <a className="thumb thumb--video" href={v.url} target="_blank" rel="noopener noreferrer" aria-label={`Открыть: ${v.title}`}>
      {inner}
    </a>
  );
}

/** Полноэкранная лента шортсов: листаем вверх-вниз, играет только видимый ролик. */
function Reel({ items, start, onClose }: { items: VideoItem[]; start: number; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(start);
  const go = (i: number) => root.current?.children[i]?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    el.children[start]?.scrollIntoView({ block: 'start' });
    el.focus();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.index));
        }
      },
      { root: el, threshold: 0.6 },
    );
    Array.from(el.children).forEach((c) => io.observe(c));
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      io.disconnect();
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [start, onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label="Шортсы">
      <button type="button" className="icon-btn reel__close" onClick={onClose} aria-label="Закрыть">
        <X size={20} />
      </button>
      <div className="reel" ref={root} tabIndex={-1}>
        {items.map((v, i) => (
          <div key={v.id} className="reel__slide" data-index={i}>
            <div className="reel__frame">
              {i === active && v.embed ? (
                <iframe src={v.embed} title={v.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
              ) : (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {v.thumb && <img src={v.thumb} alt="" onError={hideBroken} />}
                </>
              )}
              {!v.embed && (
                <a className="btn btn--accent" href={v.url} target="_blank" rel="noopener noreferrer" style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', zIndex: 3 }}>
                  <ExternalLink size={18} /> Открыть в TikTok
                </a>
              )}
            </div>
            <div className="reel__info">
              <p className="vtitle" style={{ fontSize: 17 }}>{v.title}</p>
              <p className="small" style={{ opacity: 0.75, fontWeight: 700 }}>{v.authorNick ?? '—'}</p>
            </div>
          </div>
        ))}
      </div>
      {items.length > 1 && (
        <div className="reel__rail">
          <button type="button" className="icon-btn" aria-label="Предыдущий" disabled={active === 0} onClick={() => go(active - 1)}>
            <ChevronUp size={22} />
          </button>
          <span className="small mono" style={{ fontWeight: 800 }}>{active + 1}/{items.length}</span>
          <button type="button" className="icon-btn" aria-label="Следующий" disabled={active === items.length - 1} onClick={() => go(active + 1)}>
            <ChevronDown size={22} />
          </button>
        </div>
      )}
    </div>
  );
}
