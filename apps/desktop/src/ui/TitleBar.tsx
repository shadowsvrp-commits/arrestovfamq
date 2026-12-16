import { Minus, Square, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { inTauri, windowAction } from '../lib/platform';

/** Своя полоса окна: перетаскивание, свернуть, развернуть, закрыть. В браузере кнопок окна нет. */
export function TitleBar({ children }: { children?: ReactNode }) {
  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="titlebar__slot" data-tauri-drag-region>
        {children}
      </div>
      {inTauri && (
        <div className="titlebar__win">
          <button type="button" aria-label="Свернуть" onClick={() => windowAction('minimize')}>
            <Minus size={15} />
          </button>
          <button type="button" aria-label="Развернуть" onClick={() => windowAction('maximize')}>
            <Square size={12} />
          </button>
          <button type="button" aria-label="Закрыть" className="titlebar__close" onClick={() => windowAction('close')}>
            <X size={16} />
          </button>
        </div>
      )}
    </header>
  );
}
