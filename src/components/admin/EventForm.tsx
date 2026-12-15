'use client';

import { CalendarPlus, Save } from 'lucide-react';
import { useActionState } from 'react';
import { saveEvent } from '@/app/actions/admin';
import { keepValues } from '@/lib/form-client';

export function EventForm({ title, when, exists }: { title: string; when: string; exists: boolean }) {
  const [state, action, pending] = useActionState(saveEvent, undefined);
  return (
    <form onSubmit={keepValues(action)} className="panel panel--pad admin-sec">
      <h2 className="h-card">Ближайший сбор</h2>
      <div className="form-row">
        <label className="field">
          <span className="field__label">Название</span>
          <input className="input" name="title" defaultValue={title} required maxLength={60} placeholder="Общий сбор" />
        </label>
        <label className="field">
          <span className="field__label">Дата и время (МСК)</span>
          <input className="input" name="when" type="datetime-local" defaultValue={when} required />
        </label>
      </div>
      <p role="status" className={state?.ok ? 'form-ok' : 'form-error'}>{state?.ok ?? state?.error ?? ''}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {exists && (
          <button type="submit" name="mode" value="update" className="btn btn--accent" disabled={pending}>
            <Save size={18} /> Сохранить
          </button>
        )}
        <button type="submit" name="mode" value="new" className={`btn ${exists ? 'btn--ghost' : 'btn--accent'}`} disabled={pending}>
          <CalendarPlus size={18} /> Новый сбор
        </button>
      </div>
    </form>
  );
}
