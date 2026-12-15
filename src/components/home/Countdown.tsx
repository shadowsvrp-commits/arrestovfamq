'use client';

import { useEffect, useState } from 'react';

const OPEN_MS = 3 * 3600_000;

export function Countdown({ to }: { to: string }) {
  const target = new Date(to).getTime();
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (now !== null && now >= target) {
    return <p className="timer__state">{now < target + OPEN_MS ? 'Сбор идёт' : 'Сбор прошёл'}</p>;
  }

  const left = now === null ? null : Math.max(0, target - now);
  const parts = left === null
    ? null
    : [Math.floor(left / 86400_000), Math.floor(left / 3600_000) % 24, Math.floor(left / 60_000) % 60, Math.floor(left / 1000) % 60];
  const units = ['дн', 'ч', 'мин', 'сек'];

  return (
    <div className="timer" role="timer" aria-label="До сбора">
      {units.map((u, i) => (
        <div className="timer__cell" key={u}>
          <span className="timer__num">{parts ? String(parts[i]).padStart(2, '0') : '--'}</span>
          <span className="timer__unit">{u}</span>
        </div>
      ))}
    </div>
  );
}
