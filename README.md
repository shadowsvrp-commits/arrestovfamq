# Arrestov — сайт семьи (Majestic RP)

«Много шумишь? Долго сидишь.»

Next.js 16 + PostgreSQL (Supabase) + Supabase Storage. Структура базы и права описаны в [PLAN.md](PLAN.md).

| Телефон | ПК |
|---|---|
| ![Главная на телефоне](docs/screens/phone-home.png) | ![Главная на ПК](docs/screens/desktop-home.png) |

## Запуск на своём компьютере

Нужны Node.js 20.9+ и PostgreSQL 14+.

```bash
npm install
cp .env.example .env.local      # впишите DATABASE_URL, STORAGE_DRIVER=local
npm run db:migrate              # создаст таблицы
npm run dev                     # http://localhost:3000
```

При `STORAGE_DRIVER=local` скрины сохраняются в папку `.data/uploads`.

## Деплой: Supabase + Vercel (бесплатные тарифы)

### 1. Supabase

1. Создайте проект на supabase.com. Регион — **Frankfurt (eu-central-1)**: Vercel в `vercel.json` тоже настроен на Франкфурт.
2. **Project Settings → Database → Connection string → Transaction pooler** (порт 6543). Скопируйте строку и подставьте в неё пароль базы. Это `DATABASE_URL`.
3. **Project Settings → API**: `Project URL` — это `SUPABASE_URL`, ключ `service_role` (или Secret key) — это `SUPABASE_SERVICE_ROLE_KEY`.
4. Создайте таблицы одним из способов:
   - локально: `DATABASE_URL=... npm run db:migrate`;
   - или вставьте `db/migrations/001_init.sql` в **SQL Editor** и нажмите Run.

   Миграция сама создаст публичный бакет `arrests` для скринов и закроет Data API: RLS без политик, у `anon` и `authenticated` отозваны права.

### 2. Vercel

1. Залейте проект в GitHub и импортируйте его в Vercel.
2. В **Settings → Environment Variables** добавьте:

   | Переменная | Значение |
   |---|---|
   | `DATABASE_URL` | строка Transaction pooler из Supabase |
   | `STORAGE_DRIVER` | `supabase` |
   | `SUPABASE_URL` | `https://xxxx.supabase.co` |
   | `SUPABASE_SERVICE_ROLE_KEY` | ключ service_role. **Без** префикса `NEXT_PUBLIC_` |
   | `NEXT_PUBLIC_DISCORD_URL` | ссылка-приглашение в Discord семьи |

3. Нажмите Deploy.

### 3. Первый админ

Тестовых паролей и аккаунтов в коде нет.

1. Зарегистрируйтесь на сайте своим ником.
2. Выдайте себе роль Admin, выполнив **одно** из двух:
   - на своём компьютере: `DATABASE_URL=... npm run admin:grant -- ВашНик`;
   - в Supabase → SQL Editor: `update users set role = 'admin' where lower(nick) = lower('ВашНик');`
3. Перезагрузите страницу. Админка открывается на ПК клавишами **Ctrl + Alt + A**, на телефоне — жёлтой кнопкой со щитом в шапке.

Остальные роли и доступ к видео выдаются в админке.

## Что где

```
db/migrations/001_init.sql    схема базы
scripts/                      migrate, admin:grant
src/app/                      страницы: /, /staff, /top, /chat, /video, /admin, /login
src/app/actions/              серверные действия; каждое проверяет права
src/app/api/arrests           приём ареста со скрином (проверка, перекодирование в WebP)
src/app/api/chat/stream       чат в реальном времени (Server-Sent Events)
src/components/               интерфейс
src/lib/                      база, сессии, пароли, лимиты, хранилище, роли, XP
```

## Полезно знать

- **Время** на сайте везде по Москве (МСК), как на серверах Majestic.
- **Пароли.** Восстановления по почте нет. Если участник забыл пароль, админ жмёт «Сбросить пароль» и передаёт новый лично.
- **Вход.** После 5 неверных паролей вход в этот аккаунт закрывается на 15 минут, после 20 ошибок с одного IP — тоже на 15 минут.
- **Чат.** Каждая открытая вкладка чата держит соединение до 4 минут, потом браузер сам переподключается. Для семьи на бесплатном Vercel этого хватает.
- **Скрины.** Только JPG, PNG, WebP до 4 МБ. Телефон сам уменьшает большие фото. Сервер перекодирует их в WebP и стирает метаданные.
- **Удалённый арест** скрыт из истории, не даёт XP, а его скрин стирается из хранилища.
