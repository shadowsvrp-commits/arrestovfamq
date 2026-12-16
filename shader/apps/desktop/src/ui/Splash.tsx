import { useEffect, useState } from 'react';
import { lowMotion } from '../lib/prefs';
import { Bat3D, Wordmark } from './brand';

/** Заставка при запуске: знак проявляется, по нему пробегает блик, затем слово SHADER. Не дольше секунды. */
export function Splash({ done, onGone }: { done: boolean; onGone: () => void }) {
  const [min, setMin] = useState(lowMotion());
  useEffect(() => {
    const t = setTimeout(() => setMin(true), 950);
    return () => clearTimeout(t);
  }, []);
  const leaving = done && min;
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(onGone, lowMotion() ? 0 : 320);
    return () => clearTimeout(t);
  }, [leaving, onGone]);
  return (
    <div className="splash" data-leaving={leaving || undefined} aria-label="SHADER загружается" role="status">
      <div className="splash__glow" aria-hidden="true" />
      <div className="splash__mark">
        <Bat3D width={300} />
        <span className="splash__sheen" aria-hidden="true" />
      </div>
      <Wordmark className="splash__word" />
      <p className="splash__tag">One space. Every connection.</p>
    </div>
  );
}
