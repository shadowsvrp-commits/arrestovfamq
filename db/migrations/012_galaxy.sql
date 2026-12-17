-- PHANTOM CARDS · Галактика: вход из игры по коду и постоянный онлайн-мир.
-- Прогресс Галактики живёт только здесь, на сервере. Сюжет игры хранится у игрока и сюда не попадает.
begin;

-- ───────── Вход из игры ─────────
-- Игра просит код, игрок подтверждает его в приложении SHADER. Пароль в игру не вводится.
create table game_links (
  id          bigint generated always as identity primary key,
  user_code   text not null check (user_code ~ '^[A-Z0-9]{8}$'),
  secret_hash text not null unique,
  device      text not null check (char_length(device) between 1 and 60),
  user_id     bigint references users(id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'used')),
  ip_hash     text,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  polled_at   timestamptz
);
-- Код уникален, пока ждёт подтверждения.
create unique index game_links_code_key on game_links (user_code) where status in ('pending', 'approved');
create index game_links_expires_idx on game_links (expires_at);

-- Ключ игры: хранится только хеш. Игрок видит устройства в SHADER и может отозвать любой ключ.
create table game_tokens (
  id           bigint generated always as identity primary key,
  token_hash   text not null unique,
  user_id      bigint not null references users(id) on delete cascade,
  game         text not null default 'phantom-cards' check (game in ('phantom-cards')),
  device       text not null check (char_length(device) between 1 and 60),
  created_at   timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  expires_at   timestamptz not null
);
create index game_tokens_user_idx on game_tokens (user_id);

-- ───────── Миры (серверы Галактики) ─────────
create table galaxy_worlds (
  id         text primary key check (id ~ '^[a-z0-9-]{2,24}$'),
  name       text not null check (char_length(name) between 2 and 32),
  region     text not null check (char_length(region) between 2 and 32),
  status     text not null default 'open' check (status in ('open', 'closed')),
  capacity   int  not null default 5000 check (capacity > 0),
  sort       int  not null default 0,
  created_at timestamptz not null default now()
);
insert into galaxy_worlds (id, name, region, sort) values
  ('aurora', 'Аврора', 'Европа', 1),
  ('vega',   'Вега',   'Европа', 2);

-- ───────── Пилот ─────────
-- Один пилот на аккаунт в каждом мире. Полёт и добыча — по времени сервера (job_* поля).
create table galaxy_characters (
  id            bigint generated always as identity primary key,
  user_id       bigint not null references users(id) on delete cascade,
  world_id      text not null references galaxy_worlds(id),
  name          text not null check (name ~ '^[A-Za-zА-Яа-яЁё0-9 _-]{3,16}$'),
  origin        text not null check (origin in ('pilot', 'miner', 'trader')),
  hue           smallint not null default 200 check (hue between 0 and 359),
  level         int not null default 1 check (level between 1 and 100),
  xp            int not null default 0 check (xp >= 0),
  credits       bigint not null default 0 check (credits >= 0),
  location      text not null check (location ~ '^[a-z0-9-]{2,32}$'),
  hold_lvl      smallint not null default 1 check (hold_lvl between 1 and 5),
  drill_lvl     smallint not null default 1 check (drill_lvl between 1 and 5),
  engine_lvl    smallint not null default 1 check (engine_lvl between 1 and 5),
  -- Текущее занятие: полёт (маршрут через точки) или цикл добычи.
  job           text check (job in ('travel', 'mine')),
  job_route     text[],
  job_start     timestamptz,
  job_end       timestamptz,
  job_seed      int,
  -- Итоги для карточки пилота.
  stats         jsonb not null default '{}'::jsonb,
  -- Не больше 60 действий в минуту.
  act_window    timestamptz not null default now(),
  act_count     int not null default 0,
  created_at    timestamptz not null default now(),
  seen_at       timestamptz not null default now(),
  unique (user_id, world_id)
);
create unique index galaxy_characters_name_key on galaxy_characters (world_id, lower(name));
create index galaxy_characters_here_idx on galaxy_characters (world_id, location, seen_at);

create table galaxy_cargo (
  character_id bigint not null references galaxy_characters(id) on delete cascade,
  item         text not null check (item ~ '^[a-z0-9-]{2,24}$'),
  qty          int not null check (qty > 0),
  primary key (character_id, item)
);

-- Взятые миссии. offer — ключ предложения с доски станции (день:станция:номер), чтобы не взять дважды.
create table galaxy_missions (
  id           bigint generated always as identity primary key,
  character_id bigint not null references galaxy_characters(id) on delete cascade,
  offer        text not null check (char_length(offer) <= 64),
  kind         text not null check (kind in ('deliver', 'courier')),
  station      text not null,
  target       text not null,
  item         text,
  qty          int not null default 0,
  reward       int not null check (reward >= 0),
  xp           int not null check (xp >= 0),
  status       text not null default 'active' check (status in ('active', 'done', 'abandoned')),
  taken_at     timestamptz not null default now(),
  done_at      timestamptz,
  unique (character_id, offer)
);
create index galaxy_missions_active_idx on galaxy_missions (character_id) where status = 'active';

-- В истории безопасности аккаунта видно, когда игре дали доступ и когда его отозвали.
alter table login_events drop constraint login_events_kind_check;
alter table login_events add constraint login_events_kind_check check (kind in (
  'login', 'login_failed', 'mfa_failed', 'new_device', 'recovery_used',
  'password_changed', 'mfa_on', 'mfa_off', 'session_revoked', 'sessions_revoked',
  'game_linked', 'game_revoked'
));

-- Data API Supabase закрыт для новых таблиц так же, как для остальных.
alter table game_links         enable row level security;
alter table game_tokens        enable row level security;
alter table galaxy_worlds      enable row level security;
alter table galaxy_characters  enable row level security;
alter table galaxy_cargo       enable row level security;
alter table galaxy_missions    enable row level security;
do $$
declare t text := 'game_links, game_tokens, galaxy_worlds, galaxy_characters, galaxy_cargo, galaxy_missions';
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table ' || t || ' from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table ' || t || ' from authenticated';
  end if;
end $$;

commit;
