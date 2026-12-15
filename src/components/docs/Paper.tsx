// Лист документа в американском стиле. Без хуков и 'use client': рисуется и на сервере (страница реестра),
// и в браузере (предпросмотр, выгрузка в PNG). Тексты пользователя выводятся только как текст.
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowUp } from 'lucide-react';
import { Fragment, type CSSProperties } from 'react';
import { barRuns, code128 } from '@/lib/barcode';
import { arrange, docTitle, fmtCode, HOLE_RE, ORGS, STAMPS, type Align, type Block, type Doc, type Emblem, type Layout, type OrgKey, type SigMode, type StampId, type StyleId } from '@/lib/docs';

export type PaperProps = {
  doc: Doc;
  style: StyleId;
  stamps: readonly StampId[];
  sig: SigMode;
  /** Нарисованная подпись (data:image/png). */
  sigImage?: string | null;
  /** Номер в реестре и QR-код со ссылкой на проверку. */
  code?: string | null;
  qr?: boolean[][] | null;
  verifyUrl?: string;
  revoked?: boolean;
  /** mark — подсветить незаполненное (предпросмотр), blank — линии вместо пропусков (выгрузка). */
  holes?: 'mark' | 'blank';
  /** Префикс id для SVG: на странице может быть несколько листов. */
  uid: string;
  /** Расположение блоков и печатей, которое выбрал автор. */
  layout?: Layout | null;
  /** Режим расстановки: у блоков кнопки, печати можно тащить (обработчики — в PaperEditor). */
  edit?: boolean;
};

type Place = { x: number; y: number } | undefined;
/** Печать, которую передвинули: центр в процентах листа. */
const placeAttrs = (place: Place, drag: string | undefined) => ({
  ...(place ? { 'data-pos': '', style: { '--x': `${place.x}%`, '--y': `${place.y}%` } as CSSProperties } : {}),
  ...(drag ? { 'data-drag': drag } : {}),
});

const INK = { blue: '#2741b0', red: '#c0262d', violet: '#5b2fa0', green: '#1f7a4a' } as const;

export function Paper(p: PaperProps) {
  const { doc, style, stamps, uid } = p;
  const org = ORGS[doc.org];
  const mode = p.holes ?? 'mark';
  const h = (text: string) => <Holes text={text} mode={mode} />;
  const title = docTitle(doc);
  const bar = barText(doc, p.code);
  const sealStamp = stamps.includes('seal') && style !== 'plain';
  const pos = p.layout?.pos ?? {};
  const drag = (id: string) => (p.edit ? id : undefined);
  const sealVariant = style === 'warrant' ? 'foil' : 'ink';
  const sealFree = sealStamp && !!pos.seal;
  const rect = STAMPS.filter((s) => s.id !== 'seal' && stamps.includes(s.id));

  const head =
    style === 'seal' ? (
      <header className="sh-head">
        <Seal org={doc.org} uid={`${uid}-hs`} variant="print" className="sh-head__seal" />
        <p className="sh-head__state">State of San Andreas</p>
        <p className="sh-head__org">{org.en}</p>
        <p className="sh-head__ru">{org.ru.join(' ')}</p>
        <div className="sh-rule" />
      </header>
    ) : style === 'warrant' ? (
      <header className="sw-head">
        <Seal org={doc.org} uid={`${uid}-hl`} variant="print" className="sw-head__seal" />
        <div className="sw-head__text">
          <p className="sh-head__state">State of San Andreas</p>
          <p className="sw-head__org">{org.en}</p>
          <p className="sh-head__ru">{org.ru.join(' ')}</p>
        </div>
        <Seal org={doc.org} uid={`${uid}-hr`} variant="print" className="sw-head__seal" />
      </header>
    ) : style === 'memo' ? (
      <header className="sm-head">
        <p className="sm-banner">Для служебного пользования · For official use only</p>
        <p className="sm-head__org">
          {org.en} · {doc.org === 'family' ? 'Los Santos' : 'State of San Andreas'}
        </p>
        <p className="sm-head__title">Memorandum</p>
      </header>
    ) : (
      <header className="sp-head">
        {org.ru.map((l) => (
          <span key={l}>{l}</span>
        ))}
      </header>
    );

  const titleBlock =
    style === 'memo' ? (
      <table className="sm-meta">
        <tbody>
          <tr>
            <th>Документ / Doc:</th>
            <td>
              <b>{h(title)}</b>
            </td>
          </tr>
          <tr>
            <th>Дата / Date:</th>
            <td>
              {h(doc.date)}, {h(doc.city)}
            </td>
          </tr>
          <tr>
            <th>От / From:</th>
            <td>
              {h(doc.sign.position)} {h(doc.sign.name)}
            </td>
          </tr>
          {doc.to.length > 0 && (
            <tr>
              <th>Кому / To:</th>
              <td>{doc.to.join(', ')}</td>
            </tr>
          )}
          {doc.sub && (
            <tr>
              <th>Тема / Subject:</th>
              <td>
                {h(doc.sub)}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    ) : (
      <>
        {doc.to.length > 0 && (
          <p className="sh-to">
            {doc.to.map((l, i) => (
              <Fragment key={i}>
                {i > 0 && <br />}
                {l}
              </Fragment>
            ))}
          </p>
        )}
        <div className={style === 'warrant' ? 'sw-title' : 'sh-title'}>
          {style === 'warrant' && <p className="sw-title__en">{doc.en}</p>}
          <p className="sh-title__kind">
            {h(title)}
          </p>
          {style === 'seal' && <p className="sh-title__en">{doc.en}</p>}
          {doc.sub && (
            <p className="sh-title__sub">
              {h(doc.sub)}
            </p>
          )}
        </div>
        <p className="sh-place">
          <span>
            {h(doc.city)}
          </span>
          <span>
            {h(doc.date)}
          </span>
        </p>
      </>
    );

  const sheet = (
    <article className={`sheet sheet--${style}${p.revoked ? ' sheet--void' : ''}${p.edit ? ' sheet--edit' : ''}`} data-sheet="">
      {(style === 'seal' || style === 'warrant') && <Seal org={doc.org} uid={`${uid}-wm`} variant="water" className="sheet__water" />}
      {style === 'memo' && <span className="sm-holes" aria-hidden="true" />}
      {head}
      {titleBlock}
      {style === 'memo' && <hr className="sm-hr" />}
      <div className="sheet__body">
        {arrange(doc.body, p.layout).map(({ key, b }) => (
          <BlockView key={key} k={key} b={b} h={h} align={p.layout?.align[key]} edit={p.edit} />
        ))}
      </div>

      <div className="sg">
        <div className="sg__pos">
          {h(doc.sign.position)}
        </div>
        <div className="sg__mark">
          {p.sig === 'script' && doc.sign.short && <span className="sg__script">{doc.sign.short}</span>}
          {p.sig === 'draw' && p.sigImage && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="sg__img" src={p.sigImage} alt="" />
          )}
          <span className="sg__line" />
          <span className="sg__cap">подпись · signature</span>
          {sealStamp && !sealFree && style !== 'warrant' && <Seal org={doc.org} uid={`${uid}-ss`} variant="ink" className="sg__seal" drag={drag('seal')} />}
        </div>
        <div className="sg__name">
          {h(doc.sign.name)}
        </div>
        {sealStamp && !sealFree && style === 'warrant' && <Seal org={doc.org} uid={`${uid}-fs`} variant="foil" className="sw-foil" drag={drag('seal')} />}
      </div>

      <footer className="sheet__foot">
        <div className="sheet__bar">
          <Barcode text={bar} />
          <span>{bar}</span>
        </div>
        <p className="sheet__note">
          Документ ролевой игры · сайт семьи Arrestov famq
          <br />
          {p.code ? `В реестре: № ${fmtCode(p.code)} — проверка по QR-коду` : 'Не зарегистрирован в реестре'}
        </p>
        {p.qr && p.code && (
          <div className="sheet__qr">
            <Qr data={p.qr} />
            {p.verifyUrl && <span>{p.verifyUrl.replace(/^https?:\/\//, '')}</span>}
          </div>
        )}
      </footer>
      {style === 'memo' && <p className="sm-banner sm-banner--bottom">Для служебного пользования · For official use only</p>}

      {sealFree && <Seal org={doc.org} uid={`${uid}-sf`} variant={sealVariant} className="seal-free" place={pos.seal} drag={drag('seal')} />}
      {rect.map((s) => (
        <Stamp
          key={s.id}
          uid={`${uid}-st-${s.id}`}
          id={s.id}
          ru={s.ru}
          en={s.id === 'filed' ? `FILED · ${asciiDate(doc.date)}` : s.en}
          ink={INK[s.ink]}
          place={pos[s.id]}
          drag={drag(s.id)}
        />
      ))}
      {p.revoked && <Stamp uid={`${uid}-void`} id="void" ru="ОТОЗВАН" en="VOID · REVOKED" ink={INK.red} />}
    </article>
  );

  return <div className="doc-frame">{style === 'warrant' ? <div className="sw-frame">{sheet}</div> : sheet}</div>;
}

function asciiDate(s: string): string {
  const d = s.replace(/[^\d./-]/g, '').slice(0, 10);
  return d || '__.__.____';
}

function barText(doc: Doc, code?: string | null): string {
  if (code) return `SA-${fmtCode(code)}`;
  const num = doc.num.replace(HOLE_RE, '').replace(/[^\w-]/g, '').slice(0, 10) || '0';
  const date = doc.date.replace(HOLE_RE, '').replace(/\D/g, '').slice(0, 8) || '00000000';
  return `${doc.org.toUpperCase()}-${num}-${date}`;
}

function Holes({ text, mode }: { text: string; mode: 'mark' | 'blank' }) {
  const parts = text.split(HOLE_RE);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          mode === 'mark' ? (
            <span key={i} className="hole">{p}</span>
          ) : (
            <span key={i} className="hole-blank" />
          )
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

const ALIGNS: { a: Align; label: string; Icon: typeof AlignLeft }[] = [
  { a: 'l', label: 'Влево', Icon: AlignLeft },
  { a: 'c', label: 'По центру', Icon: AlignCenter },
  { a: 'r', label: 'Вправо', Icon: AlignRight },
];

type BlockProps = { k: string; b: Block; h: (text: string) => React.ReactNode; align?: Align; edit?: boolean };

function BlockView({ k, b, h, align, edit }: BlockProps) {
  const cls = align ? ` al-${align}` : '';
  let body: React.ReactNode;
  switch (b.t) {
    case 'h':
      body = <p className={`sheet__h${cls}`}>{h(b.text)}</p>;
      break;
    case 'ol':
    case 'ul': {
      const Tag = b.t;
      body = (
        <Tag className={`sheet__${b.t}${cls}`}>
          {b.items.map((x, i) => (
            <li key={i}>{h(x)}</li>
          ))}
        </Tag>
      );
      break;
    }
    default:
      body = <p className={`sheet__p${cls}`}>{h(b.text)}</p>;
  }
  if (!edit) return body;
  return (
    <div className="blk" data-blk={k} tabIndex={0}>
      <div className="blk-tools" role="toolbar" aria-label="Расположение блока">
        {ALIGNS.map(({ a, label, Icon }) => (
          <button key={a} type="button" data-act={a} aria-label={label} title={label} aria-pressed={(align ?? 'l') === a}>
            <Icon size={15} />
          </button>
        ))}
        <button type="button" data-act="up" aria-label="Выше" title="Выше">
          <ArrowUp size={15} />
        </button>
        <button type="button" data-act="down" aria-label="Ниже" title="Ниже">
          <ArrowDown size={15} />
        </button>
      </div>
      {body}
    </div>
  );
}

// ───────── Герб ─────────

function starPath(points: number, outer: number, inner: number, rot = -90): string {
  const d: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = ((rot + (i * 180) / points) * Math.PI) / 180;
    d.push(`${i ? 'L' : 'M'}${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`);
  }
  return `${d.join(' ')}Z`;
}

function EmblemArt({ e, c }: { e: Emblem; c: string }) {
  switch (e) {
    case 'scales':
      return (
        <g stroke={c} fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <line x1="0" y1="-32" x2="0" y2="28" />
          <circle cx="0" cy="-36" r="4" fill={c} stroke="none" />
          <line x1="-31" y1="-24" x2="31" y2="-24" />
          <path d="M-31 -24 L-41 2 M-31 -24 L-21 2 M31 -24 L21 2 M31 -24 L41 2" strokeWidth="1.6" />
          <path d="M-45 2 A14 9 0 0 0 -17 2 Z M17 2 A14 9 0 0 0 45 2 Z" fill={c} stroke="none" />
          <path d="M-17 36 L17 36 L11 28 L-11 28 Z" fill={c} stroke="none" />
        </g>
      );
    case 'star':
      return (
        <g>
          <path d={starPath(5, 42, 17)} fill={c} />
          <circle r="11" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="1.5" />
        </g>
      );
    case 'star7':
      return (
        <g fill={c}>
          <path d={starPath(7, 42, 22)} />
          {Array.from({ length: 7 }, (_, i) => {
            const a = ((-90 + (i * 360) / 7) * Math.PI) / 180;
            return <circle key={i} cx={(44 * Math.cos(a)).toFixed(2)} cy={(44 * Math.sin(a)).toFixed(2)} r="4.5" />;
          })}
          <circle r="13" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="1.5" />
        </g>
      );
    case 'shield':
      return (
        <g>
          <path d="M0 -42 L33 -31 L31 6 C29 25 15 35 0 43 C-15 35 -29 25 -31 6 L-33 -31 Z" fill="none" stroke={c} strokeWidth="3.2" strokeLinejoin="round" />
          <path d={starPath(5, 17, 7)} fill={c} transform="translate(0 -6)" />
          <path d="M-20 18 H20 M-15 26 H15" stroke={c} strokeWidth="2.4" strokeLinecap="round" />
        </g>
      );
    case 'cross':
      return (
        <g>
          <path d="M-10 -38 H10 V-10 H38 V10 H10 V38 H-10 V10 H-38 V-10 H-10 Z" fill={c} />
          <path d={starPath(6, 7, 7, 0)} fill="#fff" fillOpacity=".6" />
        </g>
      );
    case 'column':
      return (
        <g fill={c}>
          <path d="M-40 -16 L0 -40 L40 -16 Z" />
          <rect x="-38" y="-13" width="76" height="5" />
          {[-30, -14, 2, 18].map((x) => (
            <rect key={x} x={x + 3} y="-5" width="7" height="31" />
          ))}
          <rect x="-38" y="27" width="76" height="5" />
          <rect x="-43" y="33" width="86" height="5" />
        </g>
      );
    default:
      return (
        <g fill={c}>
          <path d="M-19 -24 L-19 -40 L-9.5 -31 L0 -44 L9.5 -31 L19 -40 L19 -24 Z" />
          <text y="30" textAnchor="middle" fontSize="64" fontWeight="700" style={{ fontFamily: 'var(--doc-head), Georgia, serif' }}>
            A
          </text>
        </g>
      );
  }
}

/** Размер шрифта надписи по дуге: длинные названия ужимаем. */
function arcText(text: string, room: number) {
  const len = text.length;
  const fs = Math.max(8.5, Math.min(14, room / (len * 0.68)));
  return { fontSize: fs, fit: len * fs * 0.7 > room };
}

type SealVariant = 'print' | 'ink' | 'foil' | 'water';

type SealProps = { org: OrgKey; uid: string; variant: SealVariant; className?: string; place?: Place; drag?: string };

export function Seal({ org, uid, variant, className, place, drag }: SealProps) {
  const o = ORGS[org];
  const c = variant === 'foil' ? '#5c4310' : variant === 'ink' ? INK.blue : variant === 'water' ? '#000' : '#1d2f5e';
  const top = o.en.toUpperCase();
  const bottom = o.ring.toUpperCase();
  const t = arcText(top, 196);
  const b = arcText(bottom, 206);
  const font = { fontWeight: 700, letterSpacing: '.06em', style: { fontFamily: 'var(--doc-head), Georgia, serif' } } as const;
  return (
    <svg className={`seal seal--${variant}${className ? ` ${className}` : ''}`} viewBox="0 0 200 200" aria-hidden="true" {...placeAttrs(place, drag)}>
      <defs>
        <path id={`${uid}-t`} d="M28 100 A72 72 0 0 1 172 100" />
        <path id={`${uid}-b`} d="M22 100 A78 78 0 0 0 178 100" />
        {variant === 'ink' && <InkFilter id={`${uid}-ink`} seed={4} />}
        {variant === 'foil' && (
          <linearGradient id={`${uid}-gold`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fbefb8" />
            <stop offset=".35" stopColor="#d9b552" />
            <stop offset=".6" stopColor="#a47d26" />
            <stop offset="1" stopColor="#f0d98a" />
          </linearGradient>
        )}
      </defs>
      <g filter={variant === 'ink' ? `url(#${uid}-ink)` : undefined}>
        {variant === 'foil' && <path d={starPath(36, 100, 92)} transform="translate(100 100)" fill={`url(#${uid}-gold)`} />}
        <circle cx="100" cy="100" r="88" fill="none" stroke={c} strokeWidth="3" />
        <circle cx="100" cy="100" r="83" fill="none" stroke={c} strokeWidth="1" />
        <circle cx="100" cy="100" r="60" fill="none" stroke={c} strokeWidth="2" />
        <circle cx="100" cy="100" r="56" fill="none" stroke={c} strokeWidth=".8" />
        <text fill={c} fontSize={t.fontSize} {...font}>
          <textPath href={`#${uid}-t`} startOffset="50%" textAnchor="middle" {...(t.fit ? { textLength: 196, lengthAdjust: 'spacingAndGlyphs' } : {})}>
            {top}
          </textPath>
        </text>
        <text fill={c} fontSize={b.fontSize} {...font}>
          <textPath href={`#${uid}-b`} startOffset="50%" textAnchor="middle" {...(b.fit ? { textLength: 206, lengthAdjust: 'spacingAndGlyphs' } : {})}>
            {bottom}
          </textPath>
        </text>
        <path d={starPath(5, 6, 2.5)} transform="translate(22 100)" fill={c} />
        <path d={starPath(5, 6, 2.5)} transform="translate(178 100)" fill={c} />
        <g transform="translate(100 100) scale(.92)">
          <EmblemArt e={o.emblem} c={c} />
        </g>
      </g>
    </svg>
  );
}

/** Неровная краска штампа: крапины и лёгкое дрожание контура. */
function InkFilter({ id, seed }: { id: string; seed: number }) {
  return (
    <filter id={id} x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency="1.15" numOctaves="2" seed={seed} result="noise" />
      <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -3.4 2.35" result="mask" />
      <feComposite in="SourceGraphic" in2="mask" operator="in" result="ink" />
      <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="1" seed={seed + 3} result="warp" />
      <feDisplacementMap in="ink" in2="warp" scale="3" xChannelSelector="R" yChannelSelector="G" />
    </filter>
  );
}

const STAMP_FONT = { fontFamily: 'var(--head), Impact, sans-serif' };

function Stamp({ uid, id, ru, en, ink, place, drag }: { uid: string; id: string; ru: string; en: string; ink: string; place?: Place; drag?: string }) {
  const room = 214;
  const fs = Math.min(36, room / (ru.length * 0.62));
  const fit = ru.length * fs * 0.62 > room;
  return (
    <svg className={`stamp stamp--${id}`} viewBox="0 0 260 100" aria-hidden="true" {...placeAttrs(place, drag)}>
      <defs>
        <InkFilter id={`${uid}-f`} seed={id.length + 2} />
      </defs>
      <g filter={`url(#${uid}-f)`} fill={ink} stroke={ink}>
        <rect x="5" y="5" width="250" height="90" rx="12" fill="none" strokeWidth="5" />
        <rect x="14" y="14" width="232" height="72" rx="6" fill="none" strokeWidth="2" />
        <text x="130" y={en ? 55 : 64} textAnchor="middle" stroke="none" fontSize={fs}  fontWeight="700" style={STAMP_FONT} letterSpacing=".04em" {...(fit ? { textLength: room, lengthAdjust: 'spacingAndGlyphs' } : {})}>
          {ru}
        </text>
        {en && (
          <text x="130" y="76" textAnchor="middle" stroke="none" fontSize="13" fontWeight="700" style={STAMP_FONT} letterSpacing=".32em">
            {en}
          </text>
        )}
      </g>
    </svg>
  );
}

function Barcode({ text }: { text: string }) {
  const m = code128(text);
  return (
    <svg className="barcode" viewBox={`0 0 ${m.length + 20} 40`} preserveAspectRatio="none" aria-hidden="true">
      <rect width={m.length + 20} height="40" fill="#fff" fillOpacity="0" />
      {barRuns(m).map(([x, w]) => (
        <rect key={x} x={x + 10} y="0" width={w} height="40" fill="#111" />
      ))}
    </svg>
  );
}

function Qr({ data }: { data: boolean[][] }) {
  const n = data.length;
  let d = '';
  data.forEach((row, y) => row.forEach((on, x) => on && (d += `M${x + 2} ${y + 2}h1v1h-1z`)));
  return (
    <svg className="qr" viewBox={`0 0 ${n + 4} ${n + 4}`} shapeRendering="crispEdges" aria-hidden="true">
      <rect width={n + 4} height={n + 4} fill="#fff" />
      <path d={d} fill="#111" />
    </svg>
  );
}
