'use client';

import { Gauge, Palette, Rows3, Type, X } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  DENSITY_COOKIE,
  FX_COOKIE,
  PREFS_EVENT,
  savePref,
  TEXT_COOKIE,
  type Density,
  type Fx,
  type TextSize,
} from '@/lib/prefs';
import { DEFAULT_THEME, THEME_COOKIE, THEMES, type ThemeId } from '@/lib/theme';

export type Prefs = { theme: ThemeId; fx: Fx; density: Density; text: TextSize };

const FX_OPTIONS: { id: Fx; label: string; hint: string }[] = [
  { id: 'auto', label: 'Авто', hint: 'Все эффекты; анимации выключаются, если в системе включено «Уменьшить движение».' },
  { id: 'full', label: 'Полные', hint: 'Стекло, 3D и анимации всегда.' },
  { id: 'eco', label: 'Экономия', hint: 'Без размытия, 3D и анимаций: быстрее на слабом ПК и телефоне, меньше расход батареи.' },
];

/** «Внешний вид» — как настройки внешнего вида в SHADER: тема, эффекты, плотность, размер текста. */
export function Appearance({ initial, variant }: { initial: Prefs; variant: 'icon' | 'side' | 'menu' }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [p, setP] = useState<Prefs>(initial);

  function apply(next: Partial<Prefs>) {
    const merged = { ...p, ...next };
    setP(merged);
    const root = document.documentElement.dataset;
    root.theme = merged.theme;
    root.effects = merged.fx;
    root.density = merged.density;
    root.text = merged.text;
    savePref(THEME_COOKIE, merged.theme);
    savePref(FX_COOKIE, merged.fx);
    savePref(DENSITY_COOKIE, merged.density);
    savePref(TEXT_COOKIE, merged.text);
    window.dispatchEvent(new CustomEvent(PREFS_EVENT, { detail: merged }));
  }

  const open = () => {
    // Тему могли сменить кнопками на главной — берём текущую
    const t = document.documentElement.dataset.theme as ThemeId | undefined;
    if (t && t !== p.theme) setP((x) => ({ ...x, theme: t }));
    dialog.current?.showModal();
  };

  return (
    <>
      {variant === 'icon' ? (
        <button type="button" className="icon-btn" aria-label="Внешний вид" onClick={open}>
          <Palette size={20} />
        </button>
      ) : variant === 'menu' ? (
        <button type="button" className="btn btn--ghost btn--block" onClick={open}>
          <Palette size={18} /> Внешний вид
        </button>
      ) : (
        <button type="button" className="side-tool" onClick={open}>
          <Palette size={18} aria-hidden="true" /> Внешний вид
        </button>
      )}
      <dialog ref={dialog} className="dialog" aria-labelledby="ap-title">
        <div className="dialog__head">
          <h2 className="h-card" id="ap-title">Внешний вид</h2>
          <button type="button" className="icon-btn" aria-label="Закрыть" onClick={() => dialog.current?.close()}>
            <X size={18} />
          </button>
        </div>
        <div className="dialog__body ap">
          <fieldset className="ap__group">
            <legend><Palette size={16} aria-hidden="true" /> Цвет подсветки</legend>
            <div className="ap__themes">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="ap__theme"
                  aria-pressed={p.theme === t.id}
                  onClick={() => apply({ theme: t.id })}
                >
                  <span className="ap__dot" style={{ background: t.dot }} aria-hidden="true" />
                  {t.label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="ap__group">
            <legend><Gauge size={16} aria-hidden="true" /> Эффекты</legend>
            <div className="seg" role="group" aria-label="Эффекты">
              {FX_OPTIONS.map((o) => (
                <button key={o.id} type="button" aria-pressed={p.fx === o.id} onClick={() => apply({ fx: o.id })}>
                  {o.label}
                </button>
              ))}
            </div>
            <p className="small muted">{FX_OPTIONS.find((o) => o.id === p.fx)?.hint}</p>
          </fieldset>

          <div className="ap__row">
            <fieldset className="ap__group">
              <legend><Rows3 size={16} aria-hidden="true" /> Плотность</legend>
              <div className="seg" role="group" aria-label="Плотность">
                <button type="button" aria-pressed={p.density === 'cozy'} onClick={() => apply({ density: 'cozy' })}>Обычная</button>
                <button type="button" aria-pressed={p.density === 'compact'} onClick={() => apply({ density: 'compact' })}>Компактная</button>
              </div>
            </fieldset>
            <fieldset className="ap__group">
              <legend><Type size={16} aria-hidden="true" /> Текст</legend>
              <div className="seg" role="group" aria-label="Размер текста">
                <button type="button" aria-pressed={p.text === 'm'} onClick={() => apply({ text: 'm' })}>Обычный</button>
                <button type="button" aria-pressed={p.text === 'l'} onClick={() => apply({ text: 'l' })}>Крупный</button>
              </div>
            </fieldset>
          </div>

          <button
            type="button"
            className="link-btn"
            onClick={() => apply({ theme: DEFAULT_THEME, fx: 'auto', density: 'cozy', text: 'm' })}
          >
            Как было по умолчанию
          </button>
          <p className="small muted">Настройки сохраняются на этом устройстве.</p>
        </div>
      </dialog>
    </>
  );
}
