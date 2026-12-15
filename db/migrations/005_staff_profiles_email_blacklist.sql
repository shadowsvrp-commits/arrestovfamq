-- Уровни админки, профили, привязка почты, блокировки, древо с перетаскиванием и чёрный список.

-- ───────── Уровни админки (отдельно от роли в семье) ─────────
-- 0 — нет доступа, 1 Helper, 2 Moderator, 3 Admin, 4 Senior Admin, 5 Deputy Head Admin, 6 Head Admin, 7 Management.
alter table users add column staff_level smallint not null default 0 check (staff_level between 0 and 7);

-- Бывший «Admin» становится Management; роль в семье — Boss (её можно сменить в админке).
alter table users drop constraint users_role_check;
update users set staff_level = 7, role = 'boss' where role = 'admin';
alter table users add constraint users_role_check
  check (role in ('boss','deputy_boss','curator','high','senior','arrestov','newbie'));

-- ───────── Почта и блокировки ─────────
alter table users
  add column email             text check (email is null or char_length(email) <= 254),
  add column email_norm        text check (email_norm is null or char_length(email_norm) <= 254),
  add column email_verified_at timestamptz,
  add column banned_at         timestamptz,
  add column ban_reason        text check (ban_reason is null or char_length(ban_reason) <= 200),
  add column banned_by         bigint references users(id) on delete set null;
create unique index users_email_norm_key on users (email_norm) where email_norm is not null;

-- Коды подтверждения: при регистрации (аккаунта ещё нет — храним ник и хеш пароля) и при привязке почты.
create table email_codes (
  id            bigint generated always as identity primary key,
  token_hash    text not null unique,
  purpose       text not null check (purpose in ('register','bind')),
  email         text not null,
  email_norm    text not null,
  user_id       bigint references users(id) on delete cascade,
  nick          text,
  password_hash text,
  code_hash     text not null,
  attempts      smallint not null default 0,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null
);
create index email_codes_email_idx on email_codes (email_norm, created_at);

-- Заблокированная почта: с ней нельзя зарегистрироваться заново.
create table banned_emails (
  email_norm text primary key,
  reason     text,
  banned_by  bigint references users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- ───────── Профиль ─────────
alter table users
  add column avatar_path text check (avatar_path is null or avatar_path ~ '^[a-z0-9-]{8,64}\.webp$'),
  add column game_name   text check (game_name is null or char_length(game_name) <= 32),
  add column static_id   text check (static_id is null or static_id ~ '^[0-9]{1,7}$'),
  add column main_server text check (main_server is null or char_length(main_server) <= 20),
  add column discord     text check (discord is null or char_length(discord) <= 40),
  add column bio         text check (bio is null or char_length(bio) <= 300),
  add column frame       text not null default 'silver'
                         check (frame in ('silver','gold','crimson','azure','emerald','violet'));

-- ───────── Древо: привязка к аккаунту, должность, заметка, ручной порядок ─────────
alter table tree_nodes drop constraint tree_nodes_role_check;
alter table tree_nodes add constraint tree_nodes_role_check
  check (role in ('boss','deputy_boss','curator','high','senior','arrestov','newbie'));
alter table tree_nodes
  add column user_id bigint references users(id) on delete set null,
  add column title   text check (title is null or char_length(title) <= 40),
  add column note    text check (note is null or char_length(note) <= 160);
update tree_nodes t set user_id = u.id from users u where lower(u.nick) = lower(t.nick);

-- Раньше порядок задавала роль; теперь — ручной. Сохраняем то, как древо выглядело.
with ordered as (
  select id, row_number() over (
    partition by parent_id
    order by array_position(array['boss','deputy_boss','curator','high','senior','arrestov','newbie'], role), position, id
  ) as pos
  from tree_nodes
)
update tree_nodes t set position = o.pos from ordered o where o.id = t.id;

-- ───────── Чёрный список семьи (свой на каждом сервере) ─────────
create table blacklist (
  id         bigint generated always as identity primary key,
  server     text not null check (server in (
               'New York','Detroit','Chicago','San Francisco','Atlanta','San Diego',
               'Los Angeles','Miami','Las Vegas','Washington','Dallas','Boston',
               'Houston','Seattle','Phoenix','Denver','Portland','Orlando','Memphis','Другой')),
  name       text not null check (char_length(name) between 2 and 40),
  static_id  text check (static_id is null or static_id ~ '^[0-9]{1,7}$'),
  reason     text not null check (char_length(reason) between 2 and 300),
  proof_url  text check (proof_url is null or (char_length(proof_url) <= 300 and proof_url ~ '^https://')),
  added_by   bigint references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index blacklist_server_idx on blacklist (server, id desc);

alter table email_codes   enable row level security;
alter table banned_emails enable row level security;
alter table blacklist     enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table email_codes, banned_emails, blacklist from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table email_codes, banned_emails, blacklist from authenticated';
  end if;
end $$;
