'use client';

import { passwordProblem, passwordScore, SCORE_LABEL } from '@/lib/password-rules';

/** Полоска надёжности пароля с подсказкой, что не так. Проверка всё равно на сервере. */
export function PasswordMeter({ value, nick = '' }: { value: string; nick?: string }) {
  if (!value) return null;
  const score = passwordScore(value, nick);
  const problem = passwordProblem(value, nick);
  return (
    <div className="meter" data-level={score} aria-live="polite">
      <div className="meter__bar" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={i <= score ? 'on' : ''} />
        ))}
      </div>
      <span className="meter__text">
        {problem ? problem : `Надёжность: ${SCORE_LABEL[score]}`}
      </span>
    </div>
  );
}
