'use client';

import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { shDeleteApp, shMoveApp, shSaveApp } from '@/app/actions/shader-admin';
import type { ShApp } from '@/lib/shader/server';
import { APP_ICONS } from './AppIcon';

const KIND_LABEL = { web: 'Раздел сайта или ссылка', download: 'Загрузка (https)', launcher: 'Лаунчер Arrestov (ссылка из админки)', soon: 'Скоро' } as const;
const ICON_LABEL: Record<string, string> = {
  app: 'Окно', arrestov: 'Логотип Arrestov', bat: 'Знак SHADER', download: 'Загрузка', globe: 'Сайт', game: 'Игра',
  chat: 'Чат', music: 'Музыка', book: 'Книга', shield: 'Щит', tool: 'Инструмент',
};

/** Управление каталогом программ (Head Admin сайта и выше). */
export function AppsAdmin({ apps }: { apps: ShApp[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? '' : (r.error ?? 'Ошибка'));
      if (r.ok) router.refresh();
    });

  return (
    <section className="sh-section sh-admin" aria-labelledby="apps-admin">
      <h2 id="apps-admin" className="sh-h2">Управление каталогом</h2>
      <p className="sh-muted">Видно только администрации сайта. Порядок, тексты, ссылки и видимость программ.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="sh-admin__list">
        {apps.map((a, i) => (
          <details key={a.id} className="sh-card sh-admin__item">
            <summary>
              <b>{a.name}</b>
              <span className="sh-muted">{KIND_LABEL[a.kind]}{a.enabled ? '' : ' · скрыта'}</span>
              <span className="sh-admin__moves">
                <button type="button" className="icon-btn" aria-label="Выше" disabled={pending || i === 0} onClick={(e) => { e.preventDefault(); run(() => shMoveApp(a.id, 1)); }}><ArrowUp size={16} /></button>
                <button type="button" className="icon-btn" aria-label="Ниже" disabled={pending || i === apps.length - 1} onClick={(e) => { e.preventDefault(); run(() => shMoveApp(a.id, -1)); }}><ArrowDown size={16} /></button>
              </span>
            </summary>
            <AppForm app={a} pending={pending} onSave={(f) => run(() => shSaveApp(f))} onDelete={() => confirm(`Удалить «${a.name}» из каталога?`) && run(() => shDeleteApp(a.id))} />
          </details>
        ))}
        <details className="sh-card sh-admin__item">
          <summary><b><Plus size={16} aria-hidden="true" /> Добавить программу</b></summary>
          <AppForm pending={pending} onSave={(f) => run(() => shSaveApp(f))} />
        </details>
      </div>
    </section>
  );
}

function AppForm({ app, pending, onSave, onDelete }: { app?: ShApp; pending: boolean; onSave: (f: FormData) => void; onDelete?: () => void }) {
  const [kind, setKind] = useState<ShApp['kind']>(app?.kind ?? 'web');
  return (
    <form className="sh-form" action={onSave}>
      {app && <input type="hidden" name="id" value={app.id} />}
      <div className="sh-form__row">
        <label className="field"><span className="field__label">Название</span><input className="input" name="name" defaultValue={app?.name} maxLength={40} required /></label>
        <label className="field"><span className="field__label">Тип</span>
          <select className="select" name="kind" value={kind} onChange={(e) => setKind(e.target.value as ShApp['kind'])}>
            {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </div>
      <label className="field"><span className="field__label">Коротко</span><input className="input" name="tagline" defaultValue={app?.tagline} maxLength={80} /></label>
      <label className="field"><span className="field__label">Описание</span><textarea className="textarea" name="about" defaultValue={app?.about} maxLength={400} rows={2} /></label>
      {(kind === 'web' || kind === 'download') && (
        <label className="field"><span className="field__label">Ссылка</span>
          <input className="input" name="url" defaultValue={app?.url} placeholder={kind === 'web' ? '/laws или https://…' : 'https://…'} required />
        </label>
      )}
      <div className="sh-form__row">
        <label className="field"><span className="field__label">Значок</span>
          <select className="select" name="icon" defaultValue={app?.icon ?? 'app'}>
            {APP_ICONS.map((i) => <option key={i} value={i}>{ICON_LABEL[i] ?? i}</option>)}
          </select>
        </label>
        <label className="sh-check"><input type="checkbox" name="enabled" defaultChecked={app?.enabled ?? true} /> Показывать в каталоге</label>
      </div>
      <div className="sh-form__actions">
        <button className="btn btn--accent btn--sm" disabled={pending}><Save size={16} /> Сохранить</button>
        {onDelete && <button type="button" className="btn btn--danger btn--sm" disabled={pending} onClick={onDelete}><Trash2 size={16} /> Удалить</button>}
      </div>
    </form>
  );
}
