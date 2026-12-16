-- Защита аккаунта (как в SHADER): двухэтапная проверка, устройства, история входов.
-- IP по-прежнему храним только хешем; место — грубо (город и страна из заголовков хостинга).

-- ───────── Двухэтапная проверка ─────────
alter table users
  -- секрет TOTP, зашифрован APP_SECRET; пока totp_enabled_at пуст — это незавершённая настройка
  add column totp_secret     text,
  add column totp_enabled_at timestamptz,
  -- последний принятый шаг: один и тот же код дважды не примем
  add column totp_last_step  bigint not null default 0;

create table recovery_codes (
  user_id   bigint not null references users(id) on delete cascade,
  code_hash text not null,
  used_at   timestamptz,
  primary key (user_id, code_hash)
);

-- Вход прошёл по паролю, ждём код второго шага. Живёт 5 минут, 5 попыток.
create table login_challenges (
  token_hash text primary key,
  user_id    bigint not null references users(id) on delete cascade,
  next_path  text not null default '/',
  device     text not null default '',
  -- из какой вкладки начали вход: код нельзя ввести на другом устройстве
  device_key text not null default '',
  tries      int not null default 0,
  expires_at timestamptz not null
);
create index login_challenges_expires_idx on login_challenges (expires_at);

-- ───────── Устройства ─────────
alter table sessions
  add column id           bigint generated always as identity,
  add column device       text not null default '',
  add column place        text not null default '',
  add column ip_hash      text not null default '',
  -- хеш метки устройства (долгая cookie): по нему узнаём новое устройство
  add column device_key   text not null default '',
  add column last_seen_at timestamptz not null default now();
create unique index sessions_id_key on sessions (id);

-- ───────── История входов ─────────
create table login_events (
  id         bigint generated always as identity primary key,
  user_id    bigint not null references users(id) on delete cascade,
  kind       text not null check (kind in (
               'login', 'login_failed', 'mfa_failed', 'new_device', 'recovery_used',
               'password_changed', 'mfa_on', 'mfa_off', 'session_revoked', 'sessions_revoked'
             )),
  device     text not null default '',
  place      text not null default '',
  ip_hash    text not null default '',
  device_key text not null default '',
  created_at timestamptz not null default now()
);
create index login_events_user_idx on login_events (user_id, created_at desc);

-- Data API Supabase закрыт для новых таблиц так же, как для остальных.
alter table recovery_codes   enable row level security;
alter table login_challenges enable row level security;
alter table login_events     enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table recovery_codes, login_challenges, login_events from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table recovery_codes, login_challenges, login_events from authenticated';
  end if;
end $$;
