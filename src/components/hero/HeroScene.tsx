'use client';

import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { THEME_COOKIE, THEMES, themeById, type ThemeId } from '@/lib/theme';
import type { HeroSceneApi } from './scene';

const MOTION_KEY = 'arrestov:motion';
const LOGO = '/brand/logo-768.webp';

/**
 * Живой фон главной: 3D-сцена на весь блок, переключатель цветовой темы и пауза.
 * Пока сцена грузится (или если WebGL нет), на месте стоит обычный логотип.
 */
export function HeroScene({ initialTheme }: { initialTheme: ThemeId }) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = useRef<HeroSceneApi | null>(null);
  const [theme, setTheme] = useState<ThemeId>(initialTheme);
  const [paused, setPaused] = useState(false);
  const [live, setLive] = useState(false);
  const want = useRef({ paused: false, inView: true, visible: true });

  const sync = () => {
    const w = want.current;
    api.current?.setRunning(!w.paused && w.inView && w.visible);
  };

  useEffect(() => {
    const el = stage.current;
    const cv = canvas.current;
    const focus = el?.parentElement?.querySelector<HTMLElement>('.hero3d__focus');
    if (!el || !cv || !focus) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(MOTION_KEY);
    } catch {}
    const startPaused = stored === 'off' || (stored !== 'on' && reduce);
    want.current.paused = startPaused;
    setPaused(startPaused);

    let cancelled = false;
    let ro: ResizeObserver | null = null;
    let io: IntersectionObserver | null = null;
    const onVis = () => {
      want.current.visible = document.visibilityState === 'visible';
      sync();
    };

    const boot = async () => {
      const probe = document.createElement('canvas');
      if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) return;
      const { createHeroScene } = await import('./scene');
      if (cancelled) return;
      try {
        api.current = createHeroScene({
          canvas: cv,
          focus,
          logoUrl: LOGO,
          theme: themeById((document.documentElement.dataset.theme as ThemeId) || initialTheme),
          small: window.matchMedia('(max-width: 640px)').matches,
          onReady: () => !cancelled && setLive(true),
          onLost: () => !cancelled && setLive(false),
        });
      } catch {
        return;
      }
      ro = new ResizeObserver(() => api.current?.layout());
      ro.observe(el);
      ro.observe(focus);
      io = new IntersectionObserver(([e]) => {
        want.current.inView = e.isIntersecting;
        sync();
      });
      io.observe(el);
      document.addEventListener('visibilitychange', onVis);
      onVis();
    };

    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 200));
    const cancelIdle = window.cancelIdleCallback ?? window.clearTimeout;
    const handle = idle(() => void boot(), { timeout: 1500 });

    return () => {
      cancelled = true;
      cancelIdle(handle);
      ro?.disconnect();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      api.current?.dispose();
      api.current = null;
    };
    // Сцена создаётся один раз; тема и пауза меняются через api.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pickTheme(id: ThemeId) {
    setTheme(id);
    document.documentElement.dataset.theme = id;
    document.cookie = `${THEME_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`;
    api.current?.setTheme(themeById(id));
  }

  function togglePause() {
    const next = !paused;
    setPaused(next);
    want.current.paused = next;
    try {
      localStorage.setItem(MOTION_KEY, next ? 'off' : 'on');
    } catch {}
    sync();
  }

  return (
    <>
      <div className="hero3d__stage" ref={stage} data-live={live || undefined} aria-hidden="true">
        <canvas ref={canvas} className="hero3d__canvas" />
      </div>
      <div className="hero3d__ctrl" role="group" aria-label="Оформление">
        {THEMES.map((t) => (
          <button
            key={t.id}
            type="button"
            className="hero3d__dot"
            style={{ background: t.dot }}
            aria-pressed={theme === t.id}
            aria-label={`Тема: ${t.label}`}
            title={t.label}
            onClick={() => pickTheme(t.id)}
          />
        ))}
        <span className="hero3d__sep" aria-hidden="true" />
        <button type="button" className="hero3d__pause" onClick={togglePause} aria-pressed={paused} aria-label={paused ? 'Запустить анимацию' : 'Остановить анимацию'} title={paused ? 'Запустить анимацию' : 'Остановить анимацию'}>
          {paused ? <Play size={15} /> : <Pause size={15} />}
        </button>
      </div>
    </>
  );
}
