-- SHADER 0.1: аккаунты, вход, устройства, история входов, 2FA, ключи доступа, профили, значки, уведомления.
create extension if not exists citext;

create table users (
  id                  bigint generated always as identity primary key,
  username            citext not null unique check (username ~ '^[A-Za-z0-9_.]{3,32}$'),
  display_name        text not null check (char_length(display_name) between 1 and 32),
  email               citext unique check (email is null or char_length(email) <= 254),
  email_verified_at   timestamptz,
  phone               text unique check (phone is null or phone ~ '^\+[1-9][0-9]{6,14}$'),
  phone_verified_at   timestamptz,
  password_hash       text not null,
  password_changed_at timestamptz not null default now(),
  totp_secret         text,          -- зашифровано ключом сервера (AES-256-GCM)
  totp_enabled_at     timestamptz,
  created_at          timestamptz not null default now(),
  disabled_at         timestamptz,
  check (email is not null or phone is not null)
);

create table profiles (
  user_id         bigint primary key references users(id) on delete cascade,
  bio             text not null default '' check (char_length(bio) <= 190),
  status          text not null default 'online' check (status in ('online', 'idle', 'dnd', 'invisible')),
  status_text     text not null default '' check (char_length(status_text) <= 60),
  links           jsonb not null default '[]'::jsonb,
  avatar_key      text,
  avatar_animated boolean not null default false,
  banner_key      text,
  banner_animated boolean not null default false,
  accent          text not null default '#d7dae0' check (accent ~ '^#[0-9a-f]{6}$'),
  banner_color    text not null default '#1c1d22' check (banner_color ~ '^#[0-9a-f]{6}$'),
  frame           text not null default 'none',
  theme           text not null default 'graphite',
  effect          text not null default 'none',
  privacy         jsonb not null default '{}'::jsonb,
  updated_at      timestamptz not null default now()
);

-- Доверенные устройства: вход с них не требует кода. В приложении хранится только секрет, в базе — его хеш.
create table devices (
  id           bigint generated always as identity primary key,
  user_id      bigint not null references users(id) on delete cascade,
  token_hash   bytea not null unique,
  name         text not null default '',
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index devices_user_idx on devices (user_id);

-- Сессии: токен знает только приложение, в базе — sha256.
create table sessions (
  id           bigint generated always as identity primary key,
  user_id      bigint not null references users(id) on delete cascade,
  token_hash   bytea not null unique,
  device_id    bigint references devices(id) on delete set null,
  client       text not null default '',
  ip           inet,
  user_agent   text not null default '',
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at   timestamptz not null,
  revoked_at   timestamptz
);
create index sessions_user_idx on sessions (user_id) where revoked_at is null;

-- История входов и важных изменений безопасности.
create table auth_events (
  id         bigint generated always as identity primary key,
  user_id    bigint references users(id) on delete cascade,
  kind       text not null,
  ip         inet,
  client     text not null default '',
  user_agent text not null default '',
  detail     jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index auth_events_user_idx on auth_events (user_id, created_at desc);

create table recovery_codes (
  user_id   bigint not null references users(id) on delete cascade,
  code_hash bytea not null,
  used_at   timestamptz,
  primary key (user_id, code_hash)
);

-- Ключи доступа (passkeys, WebAuthn).
create table passkeys (
  id            bigint generated always as identity primary key,
  user_id       bigint not null references users(id) on delete cascade,
  credential_id text not null unique,
  public_key    bytea not null,
  counter       bigint not null default 0,
  transports    text[] not null default '{}',
  name          text not null default 'Ключ доступа',
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz
);
create index passkeys_user_idx on passkeys (user_id);

create table badges (
  code        text primary key,
  name        text not null,
  description text not null default '',
  sort        int not null default 0
);
insert into badges (code, name, description, sort) values
  ('founder', 'Основатель', 'Создатель SHADER', 0),
  ('team', 'Команда SHADOWS', 'Делает SHADER', 10),
  ('early', 'Первая волна', 'Зарегистрировался в SHADER до версии 1.0', 20),
  ('verified', 'Подтверждён', 'Личность или сообщество подтверждены командой', 30);

create table user_badges (
  user_id    bigint not null references users(id) on delete cascade,
  badge      text not null references badges(code) on delete cascade,
  granted_at timestamptz not null default now(),
  primary key (user_id, badge)
);

create table notifications (
  id         bigint generated always as identity primary key,
  user_id    bigint not null references users(id) on delete cascade,
  kind       text not null,
  title      text not null,
  body       text not null default '',
  data       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
create index notifications_user_idx on notifications (user_id, created_at desc);
