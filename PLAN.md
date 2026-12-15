# Arrestov — структура базы и план

## Стек

| Слой | Выбор | Почему |
|---|---|---|
| Сайт и сервер | **Next.js 16** (App Router, Server Actions, Route Handlers) | Одна кодовая база, все проверки прав на сервере, бесплатный хостинг на Vercel |
| База | **PostgreSQL в Supabase** (через `postgres.js`) | Настоящий SQL и транзакции. Работает с любым Postgres, проверено локально |
| Скрины | **Supabase Storage**, публичный бакет `arrests` | История арестов открыта гостям, так что ссылки на картинки могут быть публичными |
| Вход | **Свой вход по нику и паролю** | Supabase Auth требует e-mail, а здесь нужен ник |
| Пароли | **Argon2id** (`@node-rs/argon2`) | Рекомендация OWASP |
| Чат | **Server-Sent Events** (`/api/chat/stream`) | Поток с сервера без отдельного сервиса, браузер сам переподключается |
| Иконки | `lucide-react` + свои SVG (логотип, Discord, YouTube, TikTok) | Без эмодзи |

Чем это лучше «чистого Supabase»: браузер вообще не ходит в базу напрямую.
Публичного ключа Supabase на клиенте нет, в каждой таблице включён RLS
**без политик**, у ролей `anon` и `authenticated` отозваны права. Данные
читает и пишет только сервер Next.js, и каждое действие проверяет роль.

## Структура базы

```
users                         — аккаунты
  id            bigint PK
  nick          text  ^[A-Za-z0-9_]{3,24}$, уникален без учёта регистра
  password_hash text  argon2id
  role          text  admin|boss|deputy_boss|curator|high|senior|arrestov|newbie (по умолчанию newbie)
  can_publish_video bool (по умолчанию false, выдаёт админ)
  created_at

sessions                      — входы
  token_hash  text PK          sha256 токена; сам токен только в httpOnly-cookie
  user_id     → users (cascade)
  expires_at  (30 дней)

auth_attempts                 — ограничение попыток
  bucket      text            'login:nick:<ник>' | 'login:ip:<хеш>' | 'register:ip:<хеш>'
  created_at

arrests                       — дела
  id          bigint PK        = номер дела (№ 0042)
  server      text            один из 20 серверов (CHECK)
  static_id   text            ^[0-9]{1,7}$
  image_path  text            файл в Storage
  officer_id  → users          кто оформил
  created_at
  deleted_at, deleted_by       удаление админом: дело скрыто и не даёт XP, файл стирается

arrest_respects               — «Респект»
  arrest_id → arrests, user_id → users, PK (arrest_id, user_id)

events                        — сборы (актуальный = последний созданный)
  id, title (1–60), starts_at, created_by, created_at

event_attendees               — «Я буду»
  event_id → events, user_id → users, PK (event_id, user_id)

tree_nodes                    — древо состава (отдельно от аккаунтов)
  id, nick, role (boss|deputy_boss|curator|high|senior),
  parent_id → tree_nodes (кому подчиняется), position

videos                        — ролики
  id, user_id → users, title (1–80), url,
  platform youtube|tiktok, kind short|video, external_id (для плеера)

messages                      — общий чат
  id, user_id → users, body (1–500), created_at

VIEW user_stats               — XP считается, а не хранится
  arrests (без удалённых) ×10 + videos ×15 + events ×5
  уровень = floor(xp / 50) + 1
```

## Права

| Действие | Кто |
|---|---|
| Видеть баннер, историю арестов, Discord, «Войти» | все, включая гостей |
| Главная (сбор), Состав, Топ, Чат, Видео | любой аккаунт |
| «Я буду», «Респект», писать в чат | любой аккаунт |
| Оформить арест | Senior и выше |
| Публиковать видео | только с флагом `can_publish_video` |
| Удалить арест | Admin |
| Админка (роли, доступ к видео, древо, сбор, счётчики) | Admin. Для остальных `/admin` отвечает 404 |

Admin → Boss → Deputy Boss → Curator → High → Senior → Arrestov → Newbie.
Новый аккаунт = Newbie. Первого админа назначает команда
`npm run admin:grant -- Ник` — тестовых паролей в коде нет.

## Защита

- Пароли: Argon2id. Сравнение идёт с фиктивным хешем, даже если ника нет, поэтому по времени ответа не узнать, существует ли аккаунт.
- Вход: не больше 5 ошибок на ник и 20 на IP за 15 минут. Регистрация: не больше 5 с одного IP в час.
- Cookie: `httpOnly`, `Secure`, `SameSite=Lax`. Для запросов, которые что-то меняют, сервер проверяет `Origin`.
- Скрины: только JPEG, PNG или WebP, до 4 МБ. Сервер перекодирует их в WebP через `sharp`: так файл точно картинка, а метаданные стираются. Большие фото телефон сжимает сам перед отправкой.
- Чат: до 500 символов, не чаще 1 сообщения в секунду.
- Видео: принимаются только ссылки YouTube и TikTok. Плеер собирается из ID ролика, а не из присланного URL.
- Заголовки: CSP, `frame-ancestors 'none'`, `nosniff`.

## План по шагам

1. Каркас: Next.js, шрифты, дизайн-токены, миграция БД, скрипты `db:migrate` и `admin:grant`.
2. Вход и регистрация: сессии, Argon2id, лимиты, «Выйти», смена пароля.
3. Оболочка: боковое меню на ПК, меню сверху на телефоне, логотип, полицейская лента, подвал, Ctrl+Alt+A и кнопка админки на телефоне.
4. Главная: баннер, «Ближайший сбор» с таймером и «Я буду», форма ареста с живой карточкой задержанного, история арестов (увеличение, «Респект», удаление).
5. Состав: древо (на ПК горизонтальное, на телефоне вертикальное).
6. Топ: удостоверение, уровень, XP, прогресс, значки, рейтинг.
7. Чат: общий, в реальном времени (SSE).
8. Видео: фильтр «Все / Шортсы / Видео», лента шортсов со свайпом, обычные видео, публикация по доступу.
9. Админка: счётчики, сбор, роли и доступ к видео, сброс пароля, редактор древа.
10. Проверка: локальный Postgres, прогон сценариев в браузере, скриншоты телефона и ПК. README по деплою на Vercel и Supabase.
