'use client';

import { RotateCcw } from 'lucide-react';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="panel empty" style={{ marginTop: 24 }}>
      <h1 className="h-sec">Что-то пошло не так</h1>
      <p>Сервер не ответил. Попробуйте ещё раз через минуту.</p>
      <button type="button" className="btn btn--accent" onClick={reset}>
        <RotateCcw size={18} /> Повторить
      </button>
    </div>
  );
}
