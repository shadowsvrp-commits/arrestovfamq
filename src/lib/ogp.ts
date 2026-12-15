// Шаблоны постановлений Офиса Генерального прокурора (ОГП).
// Полномочия взяты из Закона «О деятельности офиса Генерального прокурора штата Сан-Андреас»:
// вызов на допрос, возбуждение дел и ордера на арест, прекращение делопроизводства,
// запрет увольнения и отстранение от должности на время следствия.

export type FieldKind = 'text' | 'textarea' | 'select' | 'articles' | 'check';
export type Field = {
  key: string;
  label: string;
  kind?: FieldKind;
  options?: readonly string[];
  placeholder?: string;
  optional?: boolean;
  def?: string;
  max?: number;
  hint?: string;
};

export type Block =
  | { t: 'right'; lines: string[] }
  | { t: 'title'; text: string; sub: string }
  | { t: 'p'; text: string }
  | { t: 'h'; text: string }
  | { t: 'ol'; items: string[] };

export type Values = Record<string, string>;

export const POSITIONS = [
  'Генеральный прокурор',
  'Заместитель Генерального прокурора',
  'Старший прокурор',
  'Прокурор',
  'Помощник прокурора',
] as const;

export const AGENCIES = [
  'Офис Генерального прокурора',
  'Federal Investigation Bureau (FIB)',
  'Los Santos Police Department (LSPD)',
  'Los Santos County Sheriff Department (LSCSD)',
  'San Andreas National Guard (SANG)',
] as const;

/** Общие поля: шапка и подпись. Их запоминаем в браузере. */
export const COMMON: Field[] = [
  { key: 'num', label: '№ постановления', placeholder: '12', max: 20 },
  { key: 'date', label: 'Дата', placeholder: '15.12.2026', max: 20 },
  { key: 'position', label: 'Должность', kind: 'select', options: POSITIONS, def: 'Прокурор' },
  { key: 'prosecutor', label: 'Имя Фамилия прокурора', placeholder: 'Franz Marmeladov', max: 60 },
];
export const REMEMBER = ['position', 'prosecutor'];

const NAME: Field = { key: 'name', label: 'Имя Фамилия гражданина', placeholder: 'John Smith', max: 60 };
const SID: Field = { key: 'sid', label: 'ID-карта (статик)', placeholder: '123456', max: 10 };
const CASE: Field = { key: 'case', label: '№ дела', placeholder: '45', max: 20 };
const ARTICLES: Field = { key: 'articles', label: 'Статьи', kind: 'articles', hint: 'Начните вводить номер или название, например «6.1» или «маска»' };

type Tpl = {
  id: string;
  title: string;
  sub: string;
  note?: string;
  fields: Field[];
  body: (v: (k: string) => string, raw: Values) => Block[];
};

const LAW_BASIS = 'руководствуясь Законом «О деятельности офиса Генерального прокурора штата Сан-Андреас» и Процессуальным кодексом штата Сан-Андреас,';
const paras = (s: string): Block[] => s.split(/\n+/).map((x) => x.trim()).filter(Boolean).map((text) => ({ t: 'p', text }));

export const TEMPLATES: Tpl[] = [
  {
    id: 'vozb',
    title: 'Возбуждение дела',
    sub: 'о возбуждении уголовного дела',
    fields: [
      NAME, SID, ARTICLES,
      { key: 'facts', label: 'Обстоятельства', kind: 'textarea', placeholder: 'Что, где и когда произошло', max: 3000 },
      { key: 'agency', label: 'Расследование поручить', kind: 'select', options: AGENCIES, def: AGENCIES[0] },
      { key: 'evidence', label: 'Доказательства (ссылки, каждая с новой строки)', kind: 'textarea', optional: true, max: 2000 },
    ],
    body: (v, raw) => [
      { t: 'p', text: `${v('me')}, рассмотрев материалы проверки в отношении гражданина ${v('name')} (ID ${v('sid')}),` },
      { t: 'h', text: 'УСТАНОВИЛ:' },
      ...(raw.facts?.trim() ? paras(raw.facts) : [{ t: 'p' as const, text: v('facts') }]),
      { t: 'p', text: `В действиях гражданина ${v('name')} усматриваются признаки преступления, предусмотренного ${v('articles')}.` },
      { t: 'p', text: `На основании изложенного, ${LAW_BASIS}` },
      { t: 'h', text: 'ПОСТАНОВИЛ:' },
      {
        t: 'ol',
        items: [
          `Возбудить уголовное дело № ${v('num')} в отношении гражданина ${v('name')} (ID ${v('sid')}) по признакам преступления, предусмотренного ${v('articles')}.`,
          `Проведение расследования поручить: ${v('agency')}.`,
          'Настоящее постановление вступает в силу с момента публикации.',
          'Постановление может быть обжаловано в порядке, установленном законодательством штата Сан-Андреас.',
        ],
      },
      ...(raw.evidence?.trim()
        ? [{ t: 'h' as const, text: 'Приложения:' }, { t: 'ol' as const, items: raw.evidence.split(/\n+/).map((s) => s.trim()).filter(Boolean) }]
        : []),
    ],
  },
  {
    id: 'dopros',
    title: 'Вызов на допрос',
    sub: 'о вызове на допрос',
    fields: [
      NAME, SID,
      { key: 'role', label: 'В качестве', kind: 'select', options: ['свидетеля', 'подозреваемого', 'потерпевшего'], def: 'свидетеля' },
      { ...CASE, optional: true },
      { key: 'when', label: 'Когда явиться', placeholder: '16.12.2026 в 20:00', max: 60 },
      { key: 'place', label: 'Куда явиться', def: 'Офис Генерального прокурора', max: 120 },
      { key: 'topic', label: 'По какому вопросу', kind: 'textarea', optional: true, max: 1000 },
    ],
    body: (v, raw) => [
      {
        t: 'p',
        text: `${v('me')}, в рамках ${raw.case?.trim() ? `расследования по делу № ${v('case')}` : 'проводимой проверки'}, руководствуясь Законом «О деятельности офиса Генерального прокурора штата Сан-Андреас»,`,
      },
      { t: 'h', text: 'ПОСТАНОВИЛ:' },
      {
        t: 'ol',
        items: [
          `Вызвать гражданина ${v('name')} (ID ${v('sid')}) на допрос в качестве ${v('role')}.`,
          `Явиться ${v('when')}. Место: ${v('place')}.`,
          ...(raw.topic?.trim() ? [`Предмет допроса: ${raw.topic.trim().replace(/\s*\n+\s*/g, ' ')}`] : []),
          'При себе иметь документ, удостоверяющий личность. Гражданин вправе явиться с адвокатом.',
          'Неявка без уважительной причины влечёт ответственность, предусмотренную законодательством штата Сан-Андреас.',
        ],
      },
    ],
  },
  {
    id: 'order',
    title: 'Ордер на арест',
    sub: 'о выдаче ордера на арест',
    note: 'Ордер на арест подписывает Генеральный прокурор или его заместитель.',
    fields: [
      NAME, SID, ARTICLES,
      { ...CASE, optional: true },
      { key: 'facts', label: 'Основания', kind: 'textarea', placeholder: 'Почему нужен арест', max: 3000 },
      { key: 'agency', label: 'Исполнение поручить', kind: 'select', options: AGENCIES, def: AGENCIES[1] },
      { key: 'place', label: 'Задержанного доставить', def: 'Офис Генерального прокурора', max: 120 },
      { key: 'term', label: 'Срок действия', def: '48 часов', max: 40 },
    ],
    body: (v, raw) => [
      { t: 'p', text: `${v('me')}, рассмотрев материалы ${raw.case?.trim() ? `уголовного дела № ${v('case')}` : 'проверки'},` },
      { t: 'h', text: 'УСТАНОВИЛ:' },
      ...(raw.facts?.trim() ? paras(raw.facts) : [{ t: 'p' as const, text: v('facts') }]),
      {
        t: 'p',
        text: `Имеются достаточные основания полагать, что гражданин ${v('name')} (ID ${v('sid')}) причастен к совершению преступления, предусмотренного ${v('articles')}.`,
      },
      { t: 'p', text: `На основании изложенного, ${LAW_BASIS}` },
      { t: 'h', text: 'ПОСТАНОВИЛ:' },
      {
        t: 'ol',
        items: [
          `Выдать ордер на арест гражданина ${v('name')} (ID ${v('sid')}).`,
          `Исполнение ордера поручить: ${v('agency')}. Задержанного доставить: ${v('place')}.`,
          `Ордер действует ${v('term')} с момента публикации.`,
          'Контроль за исполнением настоящего постановления оставляю за собой.',
        ],
      },
    ],
  },
  {
    id: 'ban',
    title: 'Запрет увольнения',
    sub: 'о запрете увольнения и отстранении от должности',
    fields: [
      NAME, SID,
      { key: 'org', label: 'Организация', placeholder: 'LSPD', max: 80 },
      { key: 'post', label: 'Должность', placeholder: 'сержант', max: 80 },
      { ...CASE, optional: true },
      { key: 'term', label: 'Срок запрета', def: '7 дней', max: 40 },
      { key: 'suspend', label: 'Отстранить от должности на время следствия', kind: 'check', def: '1' },
      { key: 'facts', label: 'Причина', kind: 'textarea', placeholder: 'В чём подозревается сотрудник', max: 3000 },
    ],
    body: (v, raw) => [
      {
        t: 'p',
        text: `${v('me')}, в рамках ${raw.case?.trim() ? `расследования по делу № ${v('case')}` : 'проводимой проверки'} в отношении гражданина ${v('name')} (ID ${v('sid')}), занимающего должность «${v('post')}» в ${v('org')},`,
      },
      { t: 'h', text: 'УСТАНОВИЛ:' },
      ...(raw.facts?.trim() ? paras(raw.facts) : [{ t: 'p' as const, text: v('facts') }]),
      { t: 'p', text: 'В целях обеспечения всестороннего и объективного расследования, руководствуясь Законом «О деятельности офиса Генерального прокурора штата Сан-Андреас»,' },
      { t: 'h', text: 'ПОСТАНОВИЛ:' },
      {
        t: 'ol',
        items: [
          `Запретить увольнение, смену личных данных и перевод гражданина ${v('name')} (ID ${v('sid')}) сроком на ${v('term')}.`,
          ...(raw.suspend === '1' ? [`Отстранить гражданина ${v('name')} от исполнения должностных обязанностей на время следствия.`] : []),
          `Руководству ${v('org')} обеспечить исполнение настоящего постановления.`,
          'Настоящее постановление вступает в силу с момента публикации.',
        ],
      },
    ],
  },
  {
    id: 'stop',
    title: 'Прекращение дела',
    sub: 'о прекращении делопроизводства',
    fields: [
      CASE, NAME, SID,
      {
        key: 'ground',
        label: 'Основание',
        kind: 'select',
        options: [
          'отсутствием события преступления',
          'отсутствием в деянии состава преступления',
          'недостаточностью доказательств',
          'невозможностью дальнейшего расследования',
        ],
        def: 'отсутствием в деянии состава преступления',
      },
      { key: 'facts', label: 'Пояснение', kind: 'textarea', optional: true, max: 3000 },
    ],
    body: (v, raw) => [
      { t: 'p', text: `${v('me')}, рассмотрев материалы уголовного дела № ${v('case')} в отношении гражданина ${v('name')} (ID ${v('sid')}),` },
      { t: 'h', text: 'УСТАНОВИЛ:' },
      ...(raw.facts?.trim() ? paras(raw.facts) : []),
      { t: 'p', text: `Дальнейшее производство по делу невозможно в связи с ${v('ground')}.` },
      { t: 'p', text: `На основании изложенного, ${LAW_BASIS}` },
      { t: 'h', text: 'ПОСТАНОВИЛ:' },
      {
        t: 'ol',
        items: [
          `Прекратить делопроизводство по уголовному делу № ${v('case')} в отношении гражданина ${v('name')} (ID ${v('sid')}) в связи с ${v('ground')}.`,
          'Отменить меры, применённые в рамках дела, если они не были отменены ранее.',
          'Постановление может быть обжаловано в порядке, установленном законодательством штата Сан-Андреас.',
        ],
      },
    ],
  },
];

/** Пустое поле в тексте: «⟨ФИО⟩». В предпросмотре подсвечивается, при копировании — «____». */
export const HOLE_RE = /⟨([^⟩]*)⟩/g;

function signOf(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? `${first[0]}. ${rest.join(' ')}` : first ?? '';
}

export function buildBlocks(tplId: string, values: Values): Block[] {
  const tpl = TEMPLATES.find((t) => t.id === tplId) ?? TEMPLATES[0];
  const all = [...COMMON, ...tpl.fields];
  const label = new Map(all.map((f) => [f.key, f.label]));
  const v = (k: string): string => {
    if (k === 'me') {
      const pos = values.position || 'Прокурор';
      return `Я, ${pos.charAt(0).toLowerCase()}${pos.slice(1)} ${v('prosecutor')}`;
    }
    const s = (values[k] ?? '').trim().replace(/\s*\n+\s*/g, ' ');
    return s || `⟨${label.get(k) ?? k}⟩`;
  };
  const prosecutor = (values.prosecutor ?? '').trim();
  return [
    { t: 'right', lines: ['Офис Генерального прокурора', 'штата Сан-Андреас'] },
    { t: 'title', text: `ПОСТАНОВЛЕНИЕ № ${v('num')}`, sub: tpl.sub },
    { t: 'p', text: `г. Лос-Сантос, ${v('date')}` },
    ...tpl.body(v, values),
    { t: 'right', lines: [values.position || 'Прокурор', v('prosecutor'), prosecutor ? signOf(prosecutor) : '⟨Подпись⟩'] },
  ];
}

/** Незаполненные обязательные поля шаблона. */
export function missing(tplId: string, values: Values): string[] {
  const tpl = TEMPLATES.find((t) => t.id === tplId) ?? TEMPLATES[0];
  return [...COMMON, ...tpl.fields]
    .filter((f) => !f.optional && f.kind !== 'check' && !(values[f.key] ?? '').trim())
    .map((f) => f.label);
}

const fill = (s: string) => s.replace(HOLE_RE, '____');

export function toBB(blocks: Block[]): string {
  return blocks
    .map((b) => {
      switch (b.t) {
        case 'right':
          return `[RIGHT]${b.lines.map(fill).join('\n')}[/RIGHT]`;
        case 'title':
          return `[CENTER][SIZE=5][B]${fill(b.text)}[/B][/SIZE]\n[B]${b.sub}[/B][/CENTER]`;
        case 'h':
          return `[B]${b.text}[/B]`;
        case 'ol':
          return b.items.map((x, i) => `${i + 1}. ${fill(x)}`).join('\n');
        default:
          return fill(b.text);
      }
    })
    .join('\n\n');
}

export function toText(blocks: Block[]): string {
  return blocks
    .map((b) => {
      switch (b.t) {
        case 'right':
          return b.lines.map(fill).join('\n');
        case 'title':
          return `${fill(b.text)}\n${b.sub}`;
        case 'ol':
          return b.items.map((x, i) => `${i + 1}. ${fill(x)}`).join('\n');
        default:
          return fill(b.text);
      }
    })
    .join('\n\n');
}
