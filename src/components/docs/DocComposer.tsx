'use client';

import { BadgeCheck, Ban, Check, Copy, ExternalLink, FilePlus2, Link2, Move, PenLine, Plus, RotateCcw, Stamp as StampIcon, Undo2, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useState, useTransition } from 'react';
import { encode } from 'uqr';
import { registerDocument, revokeDocument } from '@/app/actions/docs';
import {
  buildDoc,
  docTitle,
  draftValues,
  emptyLayout,
  fmtCode,
  missing,
  optLabel,
  optValue,
  REMEMBER,
  sanitizeDraft,
  SECTIONS,
  SIG_MODES,
  STAMPS,
  STYLES,
  TEMPLATES,
  tplById,
  toBB,
  toText,
  type Draft,
  type Field,
  type Layout,
  type SigMode,
  type StampId,
  type StyleId,
  type Values,
} from '@/lib/docs';
import type { LawRef } from '@/lib/laws-meta';
import type { MyDoc } from '@/lib/queries';
import { DocExport, type PaperData } from './DocExport';
import { Paper } from './Paper';
import { PaperEditor } from './PaperEditor';
import { SignaturePad } from './SignaturePad';

const STORE = 'arrestov:docs';
const OLD_STORE = 'arrestov:ogp';
const SIGN_STORE = 'arrestov:sign';
/** При смене шаблона переносим шапку, подписанта и гражданина. */
const CARRY = ['num', 'date', 'position', 'prosecutor', 'spos', 'blank', 'name', 'sid', 'case', 'facts'];

const cleanTitle = (t: string) =>
  t.replace(/★+/g, '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').replace(/[,;:]$/, '').trim();

function defaults(tplId: string, today: string): Values {
  const tpl = tplById(tplId);
  const v: Values = { date: today };
  for (const f of [...tpl.common, ...tpl.fields]) if (f.def !== undefined) v[f.key] = f.def;
  return v;
}

function readStore(key: string): Record<string, unknown> {
  try {
    const x = JSON.parse(localStorage.getItem(key) ?? '{}');
    return x && typeof x === 'object' ? x : {};
  } catch {
    return {};
  }
}

function writeStore(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  } catch {
    // приватный режим — не страшно
  }
}

type Props = { refs: LawRef[]; today: string; server: string; mine: MyDoc[] };

export function DocComposer({ refs, today, server, mine }: Props) {
  const router = useRouter();
  const [tplId, setTplId] = useState(TEMPLATES[0].id);
  const [values, setValues] = useState<Values>(() => defaults(TEMPLATES[0].id, today));
  const [arts, setArts] = useState<string[]>([]);
  const [style, setStyle] = useState<StyleId>(TEMPLATES[0].style);
  const [stamps, setStamps] = useState<StampId[]>(TEMPLATES[0].stamps);
  const [sig, setSig] = useState<SigMode>('script');
  const [sigImage, setSigImage] = useState<string | null>(null);
  const [padOpen, setPadOpen] = useState(false);
  const [layout, setLayout] = useState<Layout>(emptyLayout);
  const [arranging, setArranging] = useState(false);
  const [copied, setCopied] = useState<'' | 'bb' | 'text' | 'link'>('');
  const [registered, setRegistered] = useState<{ code: string; key: string } | null>(null);
  const [regError, setRegError] = useState('');
  const [busy, start] = useTransition();
  const tpl = tplById(tplId);

  // Подписанта, должность, бланк и подпись помним между визитами.
  useEffect(() => {
    const saved = { ...readStore(OLD_STORE), ...readStore(STORE) };
    const pick: Values = {};
    for (const k of REMEMBER) if (typeof saved[k] === 'string') pick[k] = (saved[k] as string).slice(0, 80);
    if (Object.keys(pick).length) setValues((v) => ({ ...v, ...pick }));
    if (saved.sig === 'script' || saved.sig === 'draw' || saved.sig === 'none') setSig(saved.sig);
    try {
      const img = localStorage.getItem(SIGN_STORE);
      if (img?.startsWith('data:image/png;base64,') && img.length < 300_000) setSigImage(img);
    } catch {
      // нет доступа к хранилищу
    }
  }, []);

  function remember(next: Values, nextSig = sig) {
    const keep: Record<string, string> = { sig: nextSig };
    for (const k of REMEMBER) if (next[k] !== undefined) keep[k] = next[k];
    writeStore(STORE, { ...readStore(STORE), ...keep });
  }

  function set(key: string, val: string) {
    setValues((v) => {
      const next = { ...v, [key]: val };
      if (REMEMBER.includes(key)) remember(next);
      return next;
    });
  }

  function pickTemplate(id: string) {
    setTplId(id);
    setLayout(emptyLayout());
    setStyle(tplById(id).style);
    setValues((v) => {
      const keep: Values = {};
      for (const k of CARRY) if (v[k]) keep[k] = v[k];
      if (tplById(id).group !== tplById(tplId).group) delete keep.num;
      return { ...defaults(id, today), ...keep };
    });
  }

  function reset() {
    setArts([]);
    setLayout(emptyLayout());
    setValues((v) => {
      const keep: Values = {};
      for (const k of REMEMBER) if (v[k]) keep[k] = v[k];
      return { ...defaults(tplId, today), ...keep };
    });
  }

  function pickSig(m: SigMode) {
    setSig(m);
    remember(values, m);
    if (m === 'draw' && !sigImage) setPadOpen(true);
  }

  function saveSignature(url: string) {
    setSigImage(url);
    writeStore(SIGN_STORE, url);
  }

  function toggleStamp(id: StampId) {
    setStamps((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  /** Загрузить документ из реестра как основу для нового. */
  function loadFrom(d: MyDoc) {
    const draft = sanitizeDraft(d.data);
    if (!draft) return;
    setTplId(draft.tpl);
    setValues({ ...defaults(draft.tpl, today), ...draft.values });
    setArts(draft.arts);
    setStyle(draft.style);
    setStamps(draft.stamps);
    setSig(draft.sig);
    setLayout(draft.layout);
    if (draft.sig === 'draw' && d.signature) setSigImage(d.signature);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const draft: Draft = useMemo(() => ({ tpl: tplId, style, stamps, sig, values, arts, layout }), [tplId, style, stamps, sig, values, arts, layout]);
  const key = useMemo(() => JSON.stringify([draft, sig === 'draw' ? sigImage : null]), [draft, sig, sigImage]);
  const full = useMemo(() => draftValues(draft), [draft]);
  const doc = useMemo(() => buildDoc(tplId, full), [tplId, full]);
  const gaps = useMemo(() => missing(tplId, full), [tplId, full]);
  const live = registered && registered.key === key ? registered.code : null;
  const verifyUrl = live && typeof window !== 'undefined' ? `${window.location.origin}/d/${live}` : '';
  const qr = useMemo(() => (verifyUrl ? encode(verifyUrl, { ecc: 'M', border: 0 }).data : null), [verifyUrl]);

  const paper: PaperData = { doc, style, stamps, sig, sigImage, code: live, qr, verifyUrl, layout };
  const moved = Object.keys(layout.align).length + layout.order.length + Object.keys(layout.pos).length > 0;
  const filename = `${docTitle(doc)}${doc.sub ? ` ${doc.sub}` : ''}`.replace(/⟨[^⟩]*⟩/g, '');

  async function copy(kind: 'bb' | 'text' | 'link') {
    try {
      await navigator.clipboard.writeText(kind === 'bb' ? toBB(doc) : kind === 'text' ? toText(doc) : verifyUrl);
      setCopied(kind);
      setTimeout(() => setCopied(''), 1600);
    } catch {
      // нет доступа к буферу
    }
  }

  function register() {
    setRegError('');
    if (gaps.length) return setRegError(`Сначала заполните: ${gaps.join(', ')}`);
    if (sig === 'draw' && !sigImage) return setRegError('Нарисуйте подпись или выберите «По имени»');
    const snapshot = key;
    start(async () => {
      const res = await registerDocument(draft, sig === 'draw' ? sigImage : null, server);
      if (res.ok) {
        setRegistered({ code: res.code, key: snapshot });
        router.refresh();
      } else {
        setRegError(res.error);
      }
    });
  }

  const ogpTpls = TEMPLATES.filter((t) => t.group === 'ogp');
  const ownTpls = TEMPLATES.filter((t) => t.group === 'own');

  return (
    <div className="ogp">
      <div className="ogp__tpls" role="tablist" aria-label="Шаблон">
        {ogpTpls.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={t.id === tplId} className="ogp__tpl" onClick={() => pickTemplate(t.id)}>
            {t.title}
          </button>
        ))}
        <span className="ogp__sep" aria-hidden="true" />
        {ownTpls.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={t.id === tplId} className="ogp__tpl ogp__tpl--own" onClick={() => pickTemplate(t.id)}>
            <FilePlus2 size={16} aria-hidden="true" /> {t.title}
          </button>
        ))}
      </div>

      <div className="ogp__grid">
        <form className="panel panel--pad ogp__form" onSubmit={(e) => e.preventDefault()}>
          <h2 className="h-card">{tpl.group === 'ogp' ? `Постановление ${doc.sub}` : 'Свой документ'}</h2>
          {tpl.note && <p className="small law-note">{tpl.note}</p>}
          <div className="ogp__fields">
            {tpl.common.map((f) => (
              <FieldInput key={`${tpl.group}-${f.key}`} f={f} value={values[f.key] ?? ''} onChange={(x) => set(f.key, x)} />
            ))}
          </div>
          <hr className="ogp__hr" />
          <div className="ogp__fields">
            {tpl.fields.map((f) =>
              f.kind === 'articles' ? (
                <ArticlesInput key={f.key} f={f} refs={refs} server={server} value={arts} onChange={setArts} />
              ) : (
                <FieldInput key={`${tpl.id}-${f.key}`} f={f} value={values[f.key] ?? ''} onChange={(x) => set(f.key, x)} />
              ),
            )}
          </div>
          <div>
            <button type="button" className="btn btn--ghost btn--sm" onClick={reset}>
              <RotateCcw size={16} /> Очистить
            </button>
          </div>
        </form>

        <section className="ogp__out" aria-label="Оформление и готовый документ">
          <div className="panel panel--pad doc-look">
            <div className="doc-look__row">
              <span className="field__label">Бланк</span>
              <div className="doc-styles" role="group" aria-label="Бланк">
                {STYLES.map((s) => (
                  <button key={s.id} type="button" className={`doc-style doc-style--${s.id}`} aria-pressed={style === s.id} onClick={() => setStyle(s.id)} title={s.hint}>
                    <span className="doc-style__thumb" aria-hidden="true" />
                    <span>{s.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="doc-look__row">
              <span className="field__label">Печати и штампы</span>
              <div className="chips" role="group" aria-label="Печати и штампы">
                {STAMPS.map((s) => (
                  <button key={s.id} type="button" className={`stamp-chip stamp-chip--${s.ink}`} aria-pressed={stamps.includes(s.id)} onClick={() => toggleStamp(s.id)}>
                    {s.id === 'seal' ? <BadgeCheck size={15} aria-hidden="true" /> : <StampIcon size={15} aria-hidden="true" />} {s.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="doc-look__row">
              <span className="field__label">Подпись</span>
              <div className="doc-sig">
                <div className="seg" role="group" aria-label="Подпись">
                  {SIG_MODES.map((m) => (
                    <button key={m.id} type="button" aria-pressed={sig === m.id} onClick={() => pickSig(m.id)}>
                      {m.label}
                    </button>
                  ))}
                </div>
                {sig === 'draw' && (
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPadOpen(true)}>
                    <PenLine size={16} /> {sigImage ? 'Нарисовать заново' : 'Нарисовать'}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="doc-arrange">
            <button type="button" className="btn btn--ghost btn--sm" aria-pressed={arranging} onClick={() => setArranging((x) => !x)}>
              <Move size={16} /> {arranging ? 'Готово' : 'Расставить блоки и печати'}
            </button>
            {moved && (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setLayout(emptyLayout())}>
                <Undo2 size={16} /> Как было
              </button>
            )}
          </div>
          {arranging && <p className="small muted">Наведите или нажмите на блок — появятся кнопки: влево, по центру, вправо, выше, ниже. Печати и штампы перетаскивайте прямо по листу.</p>}
          {arranging ? (
            <PaperEditor layout={layout} onChange={setLayout}>
              <Paper {...paper} uid="live" holes="mark" edit />
            </PaperEditor>
          ) : (
            <Paper {...paper} uid="live" holes="mark" />
          )}
          {gaps.length > 0 && <p className="small muted">Не заполнено: {gaps.join(', ')}. В тексте вместо них будет «____».</p>}

          <DocExport paper={paper} filename={filename} />
          <div className="ogp__copy">
            <button type="button" className="btn btn--ghost" onClick={() => copy('bb')}>
              {copied === 'bb' ? <Check size={18} /> : <Copy size={18} />} Текст для форума
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => copy('text')}>
              {copied === 'text' ? <Check size={18} /> : <Copy size={18} />} Просто текст
            </button>
          </div>
          <p className="small muted">«Текст для форума» — с BB-кодами: жирный, по центру, справа. Картинку можно приложить к теме или кинуть в Discord.</p>

          <div className="panel panel--pad doc-reg">
            <h3 className="h-card">Реестр документов</h3>
            {live ? (
              <>
                <p className="form-ok">
                  <BadgeCheck size={18} aria-hidden="true" /> Внесён в реестр {server}: № {fmtCode(live)}
                </p>
                <p className="small muted">
                  Лежит в разделе «{SECTIONS[doc.org]}».{' '}
                  <Link className="ulink" href={`/laws/ogp/registry?s=${encodeURIComponent(server)}`}>Открыть реестр</Link>
                </p>
                <p className="small muted">На листе появился QR-код. По нему любой откроет страницу проверки и увидит, что документ настоящий.</p>
                <div className="ogp__copy">
                  <Link className="btn btn--outline btn--sm" href={`/d/${live}`} target="_blank">
                    <ExternalLink size={16} /> Страница проверки
                  </Link>
                  <button type="button" className="btn btn--ghost btn--sm" onClick={() => copy('link')}>
                    {copied === 'link' ? <Check size={16} /> : <Link2 size={16} />} Ссылка
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="small muted">
                  {registered
                    ? 'Документ изменён после внесения, поэтому QR-кода на нём нет. Внесите новую версию, а старую при желании отзовите.'
                    : 'Внесённый документ получает номер и QR-код. По коду любой проверит, что документ настоящий и не отозван. Изменить его потом нельзя — только отозвать.'}
                </p>
                <button type="button" className="btn btn--accent" onClick={register} disabled={busy}>
                  <StampIcon size={18} /> {busy ? 'Вношу…' : 'Внести в реестр'}
                </button>
              </>
            )}
            {regError && (
              <p className="form-error" role="alert">
                {regError}
              </p>
            )}
          </div>
        </section>
      </div>

      {mine.length > 0 && <MyDocs mine={mine} onLoad={loadFrom} />}
      {padOpen && <SignaturePad onSave={saveSignature} onClose={() => setPadOpen(false)} />}
    </div>
  );
}

function MyDocs({ mine, onLoad }: { mine: MyDoc[]; onLoad: (d: MyDoc) => void }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [err, setErr] = useState('');

  function revoke(code: string) {
    if (!window.confirm(`Отозвать документ № ${fmtCode(code)}? На странице проверки он будет помечен как отозванный.`)) return;
    setErr('');
    start(async () => {
      const res = await revokeDocument(code);
      if (!res.ok) setErr(res.error ?? 'Не получилось');
      router.refresh();
    });
  }

  return (
    <section className="panel panel--pad my-docs" aria-labelledby="my-docs-title">
      <h2 className="h-card" id="my-docs-title">Мои документы в реестре</h2>
      <ul className="my-docs__list">
        {mine.map((d) => (
          <li key={d.code} data-revoked={d.revoked || undefined}>
            <div className="my-docs__main">
              <Link href={`/d/${d.code}`} className="my-docs__title" target="_blank">
                {d.title}
              </Link>
              <span className="small muted">
                № {fmtCode(d.code)} · {d.created}
                {d.server && ` · ${d.server}`}
                {d.revoked ? <b className="my-docs__void"> · отозван</b> : d.executed && <b className="my-docs__done"> · исполнено</b>}
              </span>
            </div>
            <div className="my-docs__acts">
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => onLoad(d)} title="Открыть в конструкторе как основу для нового">
                <Plus size={16} /> На основе
              </button>
              {!d.revoked && (
                <button type="button" className="btn btn--ghost btn--sm" onClick={() => revoke(d.code)} disabled={busy}>
                  <Ban size={16} /> Отозвать
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {err && <p className="form-error">{err}</p>}
    </section>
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
            <option key={optValue(o)} value={optValue(o)}>
              {optLabel(o)}
            </option>
          ))}
        </select>
      ) : f.kind === 'textarea' ? (
        <textarea id={id} className="textarea" rows={f.rows ?? 4} maxLength={f.max} placeholder={f.placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <>
          <input
            id={id}
            className="input"
            maxLength={f.max}
            placeholder={f.placeholder}
            value={value}
            list={f.kind === 'combo' ? `${id}-list` : undefined}
            autoComplete="off"
            onChange={(e) => onChange(e.target.value)}
          />
          {f.kind === 'combo' && (
            <datalist id={`${id}-list`}>
              {f.options!.map((o) => (
                <option key={optValue(o)} value={optValue(o)} />
              ))}
            </datalist>
          )}
        </>
      )}
      {f.hint && <span className="small muted">{f.hint}</span>}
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
