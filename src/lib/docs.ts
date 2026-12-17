// Конструктор документов: постановления ОГП, свой документ, бланки в американском стиле, печати и подпись.
// Полномочия ОГП взяты из Закона «О деятельности офиса Генерального прокурора штата Сан-Андреас»:
// вызов на допрос, возбуждение дел и ордера на арест, прекращение делопроизводства,
// запрет увольнения и отстранение от должности на время следствия.
// Файл общий для браузера и сервера: без обращений к базе и окружению.

export type FieldKind = 'text' | 'textarea' | 'select' | 'articles' | 'check' | 'combo';
export type Option = string | { value: string; label: string };
export type Field = {
  key: string;
  label: string;
  kind?: FieldKind;
  options?: readonly Option[];
  placeholder?: string;
  optional?: boolean;
  def?: string;
  max?: number;
  hint?: string;
  rows?: number;
};
export const optValue = (o: Option) => (typeof o === 'string' ? o : o.value);
export const optLabel = (o: Option) => (typeof o === 'string' ? o : o.label);

export type Block =
  | { t: 'p'; text: string }
  | { t: 'h'; text: string }
  | { t: 'ol'; items: string[] }
  | { t: 'ul'; items: string[] };

export type Values = Record<string, string>;

// ───────── Ведомства: шапка бланка и герб ─────────

export type Emblem = 'scales' | 'star' | 'star7' | 'shield' | 'cross' | 'column' | 'bat';
type Org = { label: string; ru: readonly string[]; en: string; ring: string; emblem: Emblem };

export const ORGS = {
  ag: { label: 'Офис Генерального прокурора', ru: ['Офис Генерального прокурора', 'штата Сан-Андреас'], en: 'Office of the Attorney General', ring: 'State of San Andreas', emblem: 'scales' },
  gov: { label: 'Правительство штата', ru: ['Правительство', 'штата Сан-Андреас'], en: 'Government of San Andreas', ring: 'State of San Andreas', emblem: 'column' },
  court: { label: 'Суд штата', ru: ['Верховный суд', 'штата Сан-Андреас'], en: 'Supreme Court', ring: 'State of San Andreas', emblem: 'scales' },
  lspd: { label: 'LSPD — полиция', ru: ['Департамент полиции', 'г. Лос-Сантос'], en: 'Los Santos Police Department', ring: 'To Protect and to Serve', emblem: 'star' },
  lscsd: { label: 'LSCSD — шериф', ru: ['Департамент шерифа', 'округа Лос-Сантос'], en: "Los Santos County Sheriff's Department", ring: 'County of Los Santos', emblem: 'star7' },
  fib: { label: 'FIB', ru: ['Федеральное бюро', 'расследований'], en: 'Federal Investigation Bureau', ring: 'Fidelity · Bravery · Integrity', emblem: 'shield' },
  sang: { label: 'SANG — Нацгвардия', ru: ['Национальная гвардия', 'штата Сан-Андреас'], en: 'San Andreas National Guard', ring: 'State of San Andreas', emblem: 'star' },
  ems: { label: 'EMS — медики', ru: ['Служба экстренной', 'медицинской помощи'], en: 'Emergency Medical Services', ring: 'State of San Andreas', emblem: 'cross' },
  family: { label: 'Семья', ru: ['Семья'], en: 'Family', ring: 'State of San Andreas', emblem: 'bat' },
} as const satisfies Record<string, Org>;
export type OrgKey = keyof typeof ORGS;
export const isOrg = (x: unknown): x is OrgKey => typeof x === 'string' && Object.hasOwn(ORGS, x);

/** Раздел реестра сервера, куда попадает документ: определяется ведомством на бланке. */
export const SECTIONS: Record<OrgKey, string> = {
  court: 'Судебные постановления',
  ag: 'Прокуратура',
  gov: 'Правительство',
  lspd: 'LSPD',
  lscsd: 'LSCSD',
  fib: 'FIB',
  sang: 'SANG',
  ems: 'EMS',
  family: 'Семья',
};
export const SECTION_KEYS = Object.keys(SECTIONS) as OrgKey[];

// ───────── Бланки, печати, подпись ─────────

export const STYLES = [
  { id: 'seal', label: 'Гербовый бланк', hint: 'Герб и шапка ведомства, печать' },
  { id: 'warrant', label: 'Ордер', hint: 'Рамка как у сертификата, золотая печать' },
  { id: 'memo', label: 'Служебная записка', hint: 'Машинопись и грифы' },
  { id: 'plain', label: 'Как на форуме', hint: 'Простой лист без украшений' },
] as const;
export type StyleId = (typeof STYLES)[number]['id'];
export const isStyle = (x: unknown): x is StyleId => STYLES.some((s) => s.id === x);

export const STAMPS = [
  { id: 'seal', label: 'Гербовая печать', ru: '', en: '', ink: 'blue' },
  { id: 'approved', label: 'Утверждено', ru: 'УТВЕРЖДЕНО', en: 'APPROVED', ink: 'blue' },
  { id: 'filed', label: 'Зарегистрировано', ru: 'ЗАРЕГИСТРИРОВАНО', en: 'FILED', ink: 'violet' },
  { id: 'urgent', label: 'Срочно', ru: 'СРОЧНО', en: 'URGENT', ink: 'red' },
  { id: 'secret', label: 'Секретно', ru: 'СЕКРЕТНО', en: 'CONFIDENTIAL', ink: 'red' },
  { id: 'copy', label: 'Копия верна', ru: 'КОПИЯ ВЕРНА', en: 'TRUE COPY', ink: 'violet' },
  { id: 'executed', label: 'Исполнено', ru: 'ИСПОЛНЕНО', en: 'EXECUTED', ink: 'green' },
] as const;
export type StampId = (typeof STAMPS)[number]['id'];
export const isStamp = (x: unknown): x is StampId => STAMPS.some((s) => s.id === x);

export const SIG_MODES = [
  { id: 'script', label: 'По имени' },
  { id: 'draw', label: 'Нарисовать' },
  { id: 'none', label: 'Без подписи' },
] as const;
export type SigMode = (typeof SIG_MODES)[number]['id'];
export const isSigMode = (x: unknown): x is SigMode => SIG_MODES.some((s) => s.id === x);

// ───────── Шаблоны ─────────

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

/** Вид документа → подпись по-английски на бланке. */
export const DOC_TYPES: Record<string, string> = {
  'ПРИКАЗ': 'Order',
  'РАСПОРЯЖЕНИЕ': 'Directive',
  'ПОСТАНОВЛЕНИЕ': 'Resolution',
  'РЕШЕНИЕ': 'Decision',
  'УКАЗ': 'Executive Order',
  'ЗАЯВЛЕНИЕ': 'Application',
  'РАПОРТ': 'Report',
  'СЛУЖЕБНАЯ ЗАПИСКА': 'Memorandum',
  'СПРАВКА': 'Certificate',
  'УВЕДОМЛЕНИЕ': 'Notice',
  'ПОВЕСТКА': 'Summons',
  'ПРЕДПИСАНИЕ': 'Injunction',
  'ХОДАТАЙСТВО': 'Motion',
  'ЖАЛОБА': 'Complaint',
  'ПРОТОКОЛ': 'Record of Proceedings',
  'РАЗРЕШЕНИЕ': 'Permit',
  'ЛИЦЕНЗИЯ': 'License',
  'ДОВЕРЕННОСТЬ': 'Power of Attorney',
  'ДОГОВОР': 'Agreement',
  'БЛАГОДАРНОСТЬ': 'Commendation',
  'ВЫГОВОР': 'Reprimand',
  'ХАРАКТЕРИСТИКА': 'Character Reference',
};

const NUM: Field = { key: 'num', label: '№ постановления', placeholder: '12', max: 20 };
const DATE: Field = { key: 'date', label: 'Дата', placeholder: '15.12.2026', max: 20 };
const SIGNER: Field = { key: 'prosecutor', label: 'Имя Фамилия прокурора', placeholder: 'Franz Marmeladov', max: 60 };
const NAME: Field = { key: 'name', label: 'Имя Фамилия гражданина', placeholder: 'John Smith', max: 60 };
const SID: Field = { key: 'sid', label: 'ID-карта (статик)', placeholder: '123456', max: 10 };
const CASE: Field = { key: 'case', label: '№ дела', placeholder: '45', max: 20 };
const ARTICLES: Field = { key: 'articles', label: 'Статьи', kind: 'articles', hint: 'Начните вводить номер или название, например «6.1» или «маска»' };

const OGP_COMMON: Field[] = [NUM, DATE, { key: 'position', label: 'Должность', kind: 'select', options: POSITIONS, def: 'Прокурор' }, SIGNER];
const OWN_COMMON: Field[] = [
  { ...NUM, label: '№ документа', placeholder: '7', optional: true },
  DATE,
  { key: 'spos', label: 'Должность подписанта', placeholder: 'Начальник LSPD', max: 80 },
  { ...SIGNER, label: 'Имя Фамилия подписанта', placeholder: 'John Smith' },
];

/** Эти поля запоминаем в браузере между визитами. */
export const REMEMBER = ['position', 'prosecutor', 'spos', 'blank'];

type Getter = (k: string) => string;
type Head = { org: OrgKey; kind: string; en: string; sub: string; to: string[]; position: string; city: string };

export type Tpl = {
  id: string;
  title: string;
  group: 'ogp' | 'own';
  note?: string;
  common: Field[];
  fields: Field[];
  style: StyleId;
  stamps: StampId[];
  head: (v: Getter, raw: Values) => Head;
  body: (v: Getter, raw: Values) => Block[];
};

const LAW_BASIS = 'руководствуясь Законом «О деятельности офиса Генерального прокурора штата Сан-Андреас» и Процессуальным кодексом штата Сан-Андреас,';
const paras = (s: string): Block[] => s.split(/\n+/).map((x) => x.trim()).filter(Boolean).map((text) => ({ t: 'p', text }));
const lines = (s: string | undefined) => (s ?? '').split(/\n+/).map((x) => x.trim()).filter(Boolean);

/** Свой текст: строка — абзац, «1.» — пункт, «- » — маркер, «КАПСОМ:» — подзаголовок. */
export function parseText(s: string): Block[] {
  const out: Block[] = [];
  const push = (t: 'ol' | 'ul', item: string) => {
    const last = out.at(-1);
    if (last && last.t === t) last.items.push(item);
    else out.push({ t, items: [item] });
  };
  for (const raw of lines(s)) {
    let m: RegExpExecArray | null;
    if ((m = /^\d{1,2}[.)]\s+(.+)$/.exec(raw))) push('ol', m[1]);
    else if ((m = /^[-–—•*]\s+(.+)$/.exec(raw))) push('ul', m[1]);
    else if (raw.length <= 48 && raw.endsWith(':') && /[A-ZА-ЯЁ]/.test(raw) && !/[a-zа-яё]/.test(raw)) out.push({ t: 'h', text: raw });
    else out.push({ t: 'p', text: raw });
  }
  return out;
}

function ogp(t: { id: string; title: string; sub: string; en: string; note?: string; style?: StyleId; fields: Field[]; body: Tpl['body'] }): Tpl {
  return {
    id: t.id,
    title: t.title,
    group: 'ogp',
    note: t.note,
    common: OGP_COMMON,
    fields: t.fields,
    style: t.style ?? 'seal',
    stamps: ['seal'],
    head: (_v, raw) => ({ org: 'ag', kind: 'ПОСТАНОВЛЕНИЕ', en: t.en, sub: t.sub, to: [], position: raw.position || 'Прокурор', city: 'г. Лос-Сантос' }),
    body: t.body,
  };
}

export const TEMPLATES: Tpl[] = [
  ogp({
    id: 'vozb',
    title: 'Возбуждение дела',
    sub: 'о возбуждении уголовного дела',
    en: 'Order to Initiate Criminal Proceedings',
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
      ...(raw.evidence?.trim() ? [{ t: 'h' as const, text: 'Приложения:' }, { t: 'ol' as const, items: lines(raw.evidence) }] : []),
    ],
  }),
  ogp({
    id: 'dopros',
    title: 'Вызов на допрос',
    sub: 'о вызове на допрос',
    en: 'Subpoena to Appear',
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
  }),
  ogp({
    id: 'order',
    title: 'Ордер на арест',
    sub: 'о выдаче ордера на арест',
    en: 'Arrest Warrant',
    style: 'warrant',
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
  }),
  ogp({
    id: 'ban',
    title: 'Запрет увольнения',
    sub: 'о запрете увольнения и отстранении от должности',
    en: 'Order of Suspension',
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
  }),
  ogp({
    id: 'stop',
    title: 'Прекращение дела',
    sub: 'о прекращении делопроизводства',
    en: 'Order of Dismissal',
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
  }),
  {
    id: 'custom',
    title: 'Свой документ',
    group: 'own',
    note: 'Приказ, рапорт, справка, повестка — любой документ от имени любого ведомства или семьи.',
    common: OWN_COMMON,
    fields: [
      { key: 'blank', label: 'Бланк ведомства', kind: 'select', options: Object.entries(ORGS).map(([value, o]) => ({ value, label: o.label })), def: 'ag' },
      { key: 'dtype', label: 'Вид документа', kind: 'combo', options: Object.keys(DOC_TYPES), def: 'ПРИКАЗ', max: 40 },
      { key: 'about', label: 'О чём (подзаголовок)', placeholder: 'о назначении на должность', optional: true, max: 120 },
      { key: 'city', label: 'Город', def: 'г. Лос-Сантос', max: 40 },
      { key: 'to', label: 'Кому (справа вверху)', kind: 'textarea', rows: 2, optional: true, max: 200, placeholder: 'Начальнику LSPD\nJohn Smith' },
      {
        key: 'text',
        label: 'Текст',
        kind: 'textarea',
        rows: 9,
        max: 6000,
        placeholder: 'В связи с … \nПРИКАЗЫВАЮ:\n1. Назначить …\n2. Контроль оставляю за собой.',
        hint: 'Каждая строка — абзац. «1.» в начале — пункт, «- » — маркер, строка КАПСОМ с двоеточием — заголовок.',
      },
    ],
    style: 'seal',
    stamps: ['seal'],
    head: (v, raw) => {
      const kind = (raw.dtype ?? '').trim().toUpperCase() || 'ДОКУМЕНТ';
      return {
        org: isOrg(raw.blank) ? raw.blank : 'ag',
        kind,
        en: DOC_TYPES[kind] ?? 'Official Document',
        sub: (raw.about ?? '').trim(),
        to: lines(raw.to).slice(0, 4),
        position: v('spos'),
        city: (raw.city ?? '').trim() || 'г. Лос-Сантос',
      };
    },
    body: (v, raw) => (raw.text?.trim() ? parseText(raw.text) : [{ t: 'p', text: v('text') }]),
  },
];

export const tplById = (id: string) => TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];

// ───────── Сборка документа ─────────

/** Пустое поле в тексте: «⟨ФИО⟩». В предпросмотре подсвечивается, при копировании — «____». */
export const HOLE_RE = /⟨([^⟩]*)⟩/g;

export function signOf(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? `${first[0]}. ${rest.join(' ')}` : first ?? '';
}

export type Doc = Head & {
  tpl: string;
  num: string;
  date: string;
  body: Block[];
  sign: { position: string; name: string; short: string };
};

export function buildDoc(tplId: string, values: Values): Doc {
  const tpl = tplById(tplId);
  const all = [...tpl.common, ...tpl.fields];
  const label = new Map(all.map((f) => [f.key, f.label]));
  const v: Getter = (k) => {
    if (k === 'me') {
      const pos = values.position || 'Прокурор';
      return `Я, ${pos.charAt(0).toLowerCase()}${pos.slice(1)} ${v('prosecutor')}`;
    }
    const s = (values[k] ?? '').trim().replace(/\s*\n+\s*/g, ' ');
    return s || `⟨${label.get(k) ?? k}⟩`;
  };
  const head = tpl.head(v, values);
  const signer = (values.prosecutor ?? '').trim();
  const numOptional = all.find((f) => f.key === 'num')?.optional;
  return {
    ...head,
    tpl: tpl.id,
    num: numOptional ? (values.num ?? '').trim() : v('num'),
    date: v('date'),
    body: tpl.body(v, values),
    sign: { position: head.position, name: v('prosecutor'), short: signer ? signOf(signer) : '' },
  };
}

export const docTitle = (d: Doc) => `${d.kind}${d.num ? ` № ${d.num}` : ''}`;

/** Незаполненные обязательные поля шаблона. */
export function missing(tplId: string, values: Values): string[] {
  const tpl = tplById(tplId);
  return [...tpl.common, ...tpl.fields]
    .filter((f) => !f.optional && f.kind !== 'check' && !(values[f.key] ?? '').trim())
    .map((f) => f.label);
}

const fill = (s: string) => s.replace(HOLE_RE, '____');

function blockText(b: Block, bb: boolean): string {
  switch (b.t) {
    case 'h':
      return bb ? `[B]${fill(b.text)}[/B]` : fill(b.text);
    case 'ol':
      return b.items.map((x, i) => `${i + 1}. ${fill(x)}`).join('\n');
    case 'ul':
      return b.items.map((x) => `• ${fill(x)}`).join('\n');
    default:
      return fill(b.text);
  }
}

export function toBB(d: Doc): string {
  const right = (l: readonly string[]) => `[RIGHT]${l.map(fill).join('\n')}[/RIGHT]`;
  return [
    right(ORGS[d.org].ru),
    ...(d.to.length ? [right(d.to)] : []),
    `[CENTER][SIZE=5][B]${fill(docTitle(d))}[/B][/SIZE]${d.sub ? `\n[B]${fill(d.sub)}[/B]` : ''}[/CENTER]`,
    `${fill(d.city)}, ${fill(d.date)}`,
    ...d.body.map((b) => blockText(b, true)),
    right([d.sign.position, d.sign.name, d.sign.short || '⟨Подпись⟩']),
  ].join('\n\n');
}

export function toText(d: Doc): string {
  return [
    ORGS[d.org].ru.join('\n'),
    ...(d.to.length ? [d.to.join('\n')] : []),
    `${fill(docTitle(d))}${d.sub ? `\n${fill(d.sub)}` : ''}`,
    `${fill(d.city)}, ${fill(d.date)}`,
    ...d.body.map((b) => blockText(b, false)),
    [d.sign.position, d.sign.name, d.sign.short || '⟨Подпись⟩'].map(fill).join('\n'),
  ].join('\n\n');
}

// ───────── Расположение блоков на листе ─────────

export type Align = 'l' | 'c' | 'r';
/** align — выравнивание блока, order — порядок блоков, pos — где стоит печать или штамп (центр, в % листа). */
export type Layout = { align: Record<string, Align>; order: string[]; pos: Record<string, { x: number; y: number }> };
export const emptyLayout = (): Layout => ({ align: {}, order: [], pos: {} });

/** Ключ блока: заголовок — по тексту («УСТАНОВИЛ:»), остальное — по номеру. */
export function blockKey(b: Block, i: number): string {
  return b.t === 'h' ? `h:${b.text.slice(0, 48)}` : `${b.t}:${i}`;
}

/** Блоки в порядке, который выбрал автор. Новые блоки встают после соседа, за которым шли. */
export function arrange(blocks: Block[], layout?: Layout | null): { key: string; b: Block }[] {
  const seen = new Set<string>();
  const items = blocks.map((b, i) => {
    let key = blockKey(b, i);
    if (seen.has(key)) key = `${key}#${i}`;
    seen.add(key);
    return { key, b };
  });
  const order = layout?.order ?? [];
  if (!order.length) return items;
  const rank = new Map(order.map((k, i) => [k, i]));
  let prev = -1;
  return items
    .map((it, i) => {
      const r = rank.get(it.key);
      if (r !== undefined) prev = Math.max(prev, r);
      return { it, s: r ?? prev + 0.5, i };
    })
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.it);
}

const KEY_RE = /^(h|p|ol|ul):[^\u0000-\u001f]{1,60}$/;
const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(n * 10) / 10));

export function sanitizeLayout(x: unknown): Layout {
  const out = emptyLayout();
  if (!x || typeof x !== 'object') return out;
  const l = x as Record<string, unknown>;
  if (l.align && typeof l.align === 'object') {
    for (const [k, v] of Object.entries(l.align).slice(0, 120)) if (KEY_RE.test(k) && (v === 'l' || v === 'c' || v === 'r')) out.align[k] = v;
  }
  if (Array.isArray(l.order)) out.order = [...new Set(l.order.filter((k): k is string => typeof k === 'string' && KEY_RE.test(k)))].slice(0, 120);
  if (l.pos && typeof l.pos === 'object') {
    for (const [k, v] of Object.entries(l.pos)) {
      if (!isStamp(k) || !v || typeof v !== 'object') continue;
      const { x: px, y: py } = v as { x?: unknown; y?: unknown };
      if (typeof px === 'number' && typeof py === 'number' && Number.isFinite(px) && Number.isFinite(py)) out.pos[k] = { x: clamp(px), y: clamp(py) };
    }
  }
  return out;
}

// ───────── Черновик для реестра: проверка на сервере ─────────

export type Draft = { tpl: string; style: StyleId; stamps: StampId[]; sig: SigMode; values: Values; arts: string[]; layout: Layout };

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g;

/** Приводит присланный черновик к допустимому виду: только поля шаблона, длины, варианты из списков. */
export function sanitizeDraft(input: unknown): Draft | null {
  if (!input || typeof input !== 'object') return null;
  const x = input as Record<string, unknown>;
  const tpl = TEMPLATES.find((t) => t.id === x.tpl);
  if (!tpl || !isStyle(x.style) || !isSigMode(x.sig)) return null;
  const stamps = Array.isArray(x.stamps) ? [...new Set(x.stamps.filter(isStamp))] : [];
  const raw = x.values && typeof x.values === 'object' ? (x.values as Record<string, unknown>) : {};
  const values: Values = {};
  for (const f of [...tpl.common, ...tpl.fields]) {
    if (f.kind === 'articles') continue;
    const r = raw[f.key];
    if (typeof r !== 'string') continue;
    const multi = f.kind === 'textarea';
    let s = r.replace(/\r\n?/g, '\n').replace(CONTROL, ' ');
    s = multi ? s.replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() : s.replace(/\s+/g, ' ').trim();
    s = s.slice(0, f.max ?? (multi ? 3000 : 120));
    if (f.kind === 'select' && !f.options!.some((o) => optValue(o) === s)) continue;
    if (f.kind === 'check') s = s === '1' ? '1' : '';
    values[f.key] = s;
  }
  const arts = Array.isArray(x.arts)
    ? [...new Set(x.arts.filter((a): a is string => typeof a === 'string').map((a) => a.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)).filter(Boolean))].slice(0, 12)
    : [];
  return { tpl: tpl.id, style: x.style, stamps, sig: x.sig, values, arts, layout: sanitizeLayout(x.layout) };
}

/** Значения для сборки: статьи — в одно поле. */
export const draftValues = (d: Pick<Draft, 'values' | 'arts'>): Values => ({ ...d.values, articles: d.arts.join(', ') });

// ───────── Номер в реестре ─────────

/** Без похожих символов: 0/O, 1/I/L. */
export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_RE = /^[2-9A-HJ-NP-Z]{8}$/;

/** «k7q2-m9xd» → «K7Q2M9XD»; чужое — null. */
export function normCode(raw: unknown): string | null {
  const c = String(raw ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  return CODE_RE.test(c) ? c : null;
}

export const fmtCode = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;
