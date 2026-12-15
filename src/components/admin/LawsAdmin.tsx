'use client';

import { Scale, Trash2, Upload } from 'lucide-react';
import { useActionState, useState, useTransition } from 'react';
import { deleteLawDoc, importLaws } from '@/app/actions/laws';
import { ALL_SERVERS, BASE_SERVER, LAW_SERVERS } from '@/lib/laws-meta';
import { keepValues } from '@/lib/form-client';

type Doc = { id: number; server: string; code: string; name: string; n: number; updated: string };

const KNOWN = [
  ['УК', 'Уголовный кодекс штата Сан-Андреас'],
  ['АК', 'Кодекс об административных правонарушениях'],
  ['ПК', 'Процессуальный кодекс'],
  ['ДК', 'Дорожный кодекс'],
  ['ТК', 'Трудовой кодекс'],
  ['Конст.', 'Конституция штата Сан-Андреас'],
  ['ЗОТ', 'О закрытых, охраняемых и особо охраняемых территориях'],
  ['ОПП', 'Основные правила проекта'],
  ['ПГС', 'Правила государственных организаций'],
] as const;

export function LawsAdmin({ docs }: { docs: Doc[] }) {
  const [state, action, pending] = useActionState(importLaws, undefined);
  const [name, setName] = useState('');
  const [busy, start] = useTransition();
  const [err, setErr] = useState('');

  function onCode(code: string) {
    const known = KNOWN.find(([c]) => c.toLowerCase() === code.trim().toLowerCase());
    if (known && !name) setName(known[1]);
  }

  function remove(d: Doc) {
    if (!confirm(`Удалить ${d.code} (${d.server})?`)) return;
    start(async () => {
      const r = await deleteLawDoc(d.id);
      setErr(r.ok ? '' : r.error);
    });
  }

  return (
    <section className="panel panel--pad admin-sec">
      <h2 className="h-card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Scale size={20} aria-hidden="true" /> Законы
      </h2>
      <p className="small muted">
        Откройте тему закона на форуме своего сервера, выделите весь текст, скопируйте и вставьте сюда. Сайт сам
        разобьёт его на статьи (по строкам «Статья 12.8 …» или «12.8 …»). Повторная загрузка того же свода заменяет
        старую версию. Если у сервера своего свода нет, участники видят редакцию {BASE_SERVER}.
      </p>

      {docs.length > 0 && (
        <ul className="law-docs">
          {docs.map((d) => (
            <li key={d.id}>
              <span className="law-docs__code">{d.code}</span>
              <span className="law-docs__main">
                <b>{d.server}</b>
                <span className="small muted">
                  {d.name} · {d.n} ст. · {d.updated}
                </span>
              </span>
              <button type="button" className="icon-btn icon-btn--danger" aria-label={`Удалить ${d.code} (${d.server})`} disabled={busy} onClick={() => remove(d)}>
                <Trash2 size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {err && <p className="form-error">{err}</p>}

      <form onSubmit={keepValues(action)} className="law-import">
        <div className="row-2">
          <label className="field">
            <span className="field__label">Сервер</span>
            <select className="select" name="server" defaultValue={BASE_SERVER}>
              <option value={ALL_SERVERS}>{ALL_SERVERS} (правила проекта)</option>
              {LAW_SERVERS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field__label">Сокращение</span>
            <input className="input" name="code" list="law-codes" required maxLength={16} placeholder="УК" onChange={(e) => onCode(e.target.value)} />
            <datalist id="law-codes">
              {KNOWN.map(([c]) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
        </div>
        <label className="field">
          <span className="field__label">Название</span>
          <input className="input" name="name" required maxLength={160} value={name} onChange={(e) => setName(e.target.value)} placeholder="Уголовный кодекс штата Сан-Андреас" />
        </label>
        <label className="field">
          <span className="field__label">Ссылка на тему форума</span>
          <input className="input" name="url" type="url" inputMode="url" maxLength={500} placeholder="https://forum.majestic-rp.ru/threads/…" />
        </label>
        <label className="field">
          <span className="field__label">Текст закона</span>
          <textarea className="textarea law-import__text" name="text" required rows={10} placeholder={'Статья 1.1. …\nч. 1 …\nНаказание: …'} />
        </label>
        <p role="status" className={state?.ok ? 'form-ok' : 'form-error'}>{state?.ok ?? state?.error ?? ''}</p>
        <div>
          <button type="submit" className="btn btn--accent" disabled={pending}>
            <Upload size={18} /> {pending ? 'Загружаю…' : 'Загрузить'}
          </button>
        </div>
      </form>
    </section>
  );
}
