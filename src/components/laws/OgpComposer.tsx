'use client';

import { Check, Copy, Plus, RotateCcw, X } from 'lucide-react';
import { Fragment, useEffect, useId, useMemo, useState } from 'react';
import type { LawRef } from '@/lib/laws-meta';
import { buildBlocks, COMMON, HOLE_RE, missing, REMEMBER, TEMPLATES, toBB, toText, type Field, type Values } from '@/lib/ogp';

const STORE = 'arrestov:ogp';

const cleanTitle = (t: string) =>
  t.replace(/★+/g, '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').replace(/[,;:]$/, '').trim();

function defaults(tplId: string, today: string): Values {
  const tpl = TEMPLATES.find((t) => t.id === tplId)!;
  const v: Values = { date: today };
  for (const f of [...COMMON, ...tpl.fields]) if (f.def !== undefined) v[f.key] = f.def;
  return v;
}

export function OgpComposer({ refs, today, server }: { refs: LawRef[]; today: string; server: string }) {
  const [tplId, setTplId] = useState(TEMPLATES[0].id);
  const [values, setValues] = useState<Values>(() => defaults(TEMPLATES[0].id, today));
  const [arts, setArts] = useState<string[]>([]);
  const [copied, setCopied] = useState<'' | 'bb' | 'text'>('');
  const tpl = TEMPLATES.find((t) => t.id === tplId)!;

  // Должность и имя прокурора помним между визитами.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Values;
      const pick: Values = {};
      for (const k of REMEMBER) if (typeof saved[k] === 'string') pick[k] = saved[k].slice(0, 80);
      if (Object.keys(pick).length) setValues((v) => ({ ...v, ...pick }));
    } catch {
      // повреждённые данные просто игнорируем
    }
  }, []);

  function set(key: string, val: string) {
    setValues((v) => {
      const next = { ...v, [key]: val };
      if (REMEMBER.includes(key)) {
        try {
          const keep: Values = {};
          for (const k of REMEMBER) keep[k] = next[k] ?? '';
          localStorage.setItem(STORE, JSON.stringify(keep));
        } catch {
          // приватный режим — не страшно
        }
      }
      return next;
    });
  }

  function pickTemplate(id: string) {
    setTplId(id);
    // Общие поля, гражданина и статьи переносим, остальное — по умолчанию нового шаблона.
    setValues((v) => {
      const keep: Values = {};
      for (const k of ['num', 'date', 'position', 'prosecutor', 'name', 'sid', 'case', 'facts']) if (v[k]) keep[k] = v[k];
      return { ...defaults(id, today), ...keep };
    });
  }

  function reset() {
    setArts([]);
    setValues((v) => ({ ...defaults(tplId, today), position: v.position, prosecutor: v.prosecutor }));
  }

  const full = useMemo(() => ({ ...values, articles: arts.join(', ') }), [values, arts]);
  const blocks = useMemo(() => buildBlocks(tplId, full), [tplId, full]);
  const gaps = useMemo(() => missing(tplId, full), [tplId, full]);

  async function copy(kind: 'bb' | 'text') {
    try {
      await navigator.clipboard.writeText(kind === 'bb' ? toBB(blocks) : toText(blocks));
      setCopied(kind);
      setTimeout(() => setCopied(''), 1600);
    } catch {
      // нет доступа к буферу
    }
  }

  return (
    <div className="ogp">
      <div className="ogp__tpls" role="tablist" aria-label="Шаблон">
        {TEMPLATES.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={t.id === tplId} className="ogp__tpl" onClick={() => pickTemplate(t.id)}>
            {t.title}
          </button>
        ))}
      </div>

      <div className="ogp__grid">
        <form className="panel panel--pad ogp__form" onSubmit={(e) => e.preventDefault()}>
          <h2 className="h-card">Постановление {tpl.sub}</h2>
          {tpl.note && <p className="small law-note">{tpl.note}</p>}
          <div className="ogp__fields">
            {COMMON.map((f) => (
              <FieldInput key={f.key} f={f} value={values[f.key] ?? ''} onChange={(x) => set(f.key, x)} />
            ))}
          </div>
          <hr className="ogp__hr" />
          <div className="ogp__fields">
            {tpl.fields.map((f) =>
              f.kind === 'articles' ? (
                <ArticlesInput key={f.key} f={f} refs={refs} server={server} value={arts} onChange={setArts} />
              ) : (
                <FieldInput key={f.key} f={f} value={values[f.key] ?? ''} onChange={(x) => set(f.key, x)} />
              ),
            )}
          </div>
          <div>
            <button type="button" className="btn btn--ghost btn--sm" onClick={reset}>
              <RotateCcw size={16} /> Очистить
            </button>
          </div>
        </form>

        <section className="ogp__out" aria-label="Готовый текст">
          <div className="paper">
            {blocks.map((b, i) => (
              <PaperBlock key={i} b={b} />
            ))}
          </div>
          {gaps.length > 0 && (
            <p className="small muted">
              Не заполнено: {gaps.join(', ')}. В тексте вместо них будет «____».
            </p>
          )}
          <div className="ogp__copy">
            <button type="button" className="btn btn--accent" onClick={() => copy('bb')}>
              {copied === 'bb' ? <Check size={18} /> : <Copy size={18} />} Для форума
            </button>
            <button type="button" className="btn btn--outline" onClick={() => copy('text')}>
              {copied === 'text' ? <Check size={18} /> : <Copy size={18} />} Просто текст
            </button>
          </div>
          <p className="small muted">«Для форума» — с BB-кодами: жирный, по центру, справа. Вставляйте в новую тему как есть.</p>
        </section>
      </div>
    </div>
  );
}

function FieldInput({ f, value, onChange }: { f: Field; value: string; onChange: (v: string) => void }) {
  const id = useId();
  if (f.kind === 'check') {
    return (
      <label className="ogp__check">
        <input type="checkbox" checked={value === '1'} onChange={(e) => onChange(e.target.checked ? '1' : '')} />
        <span>{f.label}</span>
      </label>
    );
  }
  return (
    <div className={`field${f.kind === 'textarea' ? ' ogp__wide' : ''}`}>
      <label className="field__label" htmlFor={id}>
        {f.label}
        {f.optional && <span className="ogp__opt"> · необязательно</span>}
      </label>
      {f.kind === 'select' ? (
        <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)}>
          {f.options!.map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
      ) : f.kind === 'textarea' ? (
        <textarea id={id} className="textarea" rows={4} maxLength={f.max} placeholder={f.placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} className="input" maxLength={f.max} placeholder={f.placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}

function ArticlesInput({ f, refs, server, value, onChange }: { f: Field; refs: LawRef[]; server: string; value: string[]; onChange: (v: string[]) => void }) {
  const id = useId();
  const [draft, setDraft] = useState('');
  const options = useMemo(
    () =>
      refs.map((r) => {
        const t = cleanTitle(r.title);
        return { label: `${r.code} ${r.num}${t ? ` — ${t.length > 80 ? t.slice(0, 79) + '…' : t}` : ''}`, ref: `ст. ${r.num} ${r.code}` };
      }),
    [refs],
  );

  function add(raw: string) {
    const hit = options.find((o) => o.label === raw);
    const ref = (hit ? hit.ref : raw).trim().replace(/\s+/g, ' ').slice(0, 60);
    if (ref && !value.includes(ref) && value.length < 12) onChange([...value, ref]);
    setDraft('');
  }

  return (
    <div className="field ogp__wide">
      <label className="field__label" htmlFor={id}>{f.label}</label>
      {value.length > 0 && (
        <div className="chips">
          {value.map((a) => (
            <span key={a} className="art-chip">
              {a}
              <button type="button" aria-label={`Убрать ${a}`} onClick={() => onChange(value.filter((x) => x !== a))}>
                <X size={14} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="ogp__add">
        <input
          id={id}
          className="input"
          list={`${id}-list`}
          value={draft}
          placeholder="6.1, ч. 2 ст. 12.8 УК…"
          autoComplete="off"
          onChange={(e) => {
            const x = e.target.value;
            if (options.some((o) => o.label === x)) add(x);
            else setDraft(x);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add(draft);
            }
          }}
        />
        <button type="button" className="icon-btn" aria-label="Добавить статью" onClick={() => add(draft)} disabled={!draft.trim()}>
          <Plus size={18} />
        </button>
      </div>
      <datalist id={`${id}-list`}>
        {options.map((o) => (
          <option key={o.label} value={o.label} />
        ))}
      </datalist>
      <span className="small muted">{f.hint} · подсказки — по законам {server}</span>
    </div>
  );
}

function Holes({ text }: { text: string }) {
  const parts = text.split(HOLE_RE);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <span key={i} className="hole">{p}</span>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

function PaperBlock({ b }: { b: ReturnType<typeof buildBlocks>[number] }) {
  switch (b.t) {
    case 'right':
      return (
        <p className="paper__right">
          {b.lines.map((l, i) => (
            <Fragment key={i}>
              {i > 0 && <br />}
              <Holes text={l} />
            </Fragment>
          ))}
        </p>
      );
    case 'title':
      return (
        <p className="paper__title">
          <b className="paper__big"><Holes text={b.text} /></b>
          <br />
          <b>{b.sub}</b>
        </p>
      );
    case 'h':
      return <p><b>{b.text}</b></p>;
    case 'ol':
      return (
        <ol className="paper__ol">
          {b.items.map((x, i) => (
            <li key={i}><Holes text={x} /></li>
          ))}
        </ol>
      );
    default:
      return <p><Holes text={b.text} /></p>;
  }
}
