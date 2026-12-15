-- Arrestov: начальная схема.
-- Весь доступ к данным идёт через сервер Next.js (роль владельца базы).
-- В конце файла Supabase Data API закрывается: RLS без политик + отзыв прав у anon/authenticated.

create table users (
  id                bigint generated always as identity primary key,
  nick              text not null check (nick ~ '^[A-Za-z0-9_]{3,24}$'),
  password_hash     text not null,
  role              text not null default 'newbie'
                    check (role in ('admin','boss','deputy_boss','curator','high','senior','arrestov','newbie')),
  can_publish_video boolean not null default false,
  created_at        timestamptz not null default now()
);
create unique index users_nick_lower_key on users (lower(nick));

create table sessions (
  token_hash text primary key,
  user_id    bigint not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_user_idx on sessions (user_id);
create index sessions_expires_idx on sessions (expires_at);

create table auth_attempts (
  id         bigint generated always as identity primary key,
  bucket     text not null,
  created_at timestamptz not null default now()
);
create index auth_attempts_bucket_idx on auth_attempts (bucket, created_at);

create table arrests (
  id         bigint generated always as identity primary key,
  server     text not null check (server in (
               'New York','Detroit','Chicago','San Francisco','Atlanta','San Diego',
               'Los Angeles','Miami','Las Vegas','Washington','Dallas','Boston',
               'Houston','Seattle','Phoenix','Denver','Portland','Orlando','Memphis','Другой')),
  static_id  text not null check (static_id ~ '^[0-9]{1,7}$'),
  image_path text not null,
  officer_id bigint references users(id) on delete set null,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by bigint references users(id) on delete set null
);
create index arrests_live_idx on arrests (id desc) where deleted_at is null;
create index arrests_officer_idx on arrests (officer_id) where deleted_at is null;

create table arrest_respects (
  arrest_id  bigint not null references arrests(id) on delete cascade,
  user_id    bigint not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (arrest_id, user_id)
);

create table events (
  id         bigint generated always as identity primary key,
  title      text not null check (char_length(title) between 1 and 60),
  starts_at  timestamptz not null,
  created_by bigint references users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table event_attendees (
  event_id   bigint not null references events(id) on delete cascade,
  user_id    bigint not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index event_attendees_user_idx on event_attendees (user_id);

create table tree_nodes (
  id         bigint generated always as identity primary key,
  nick       text not null check (char_length(nick) between 1 and 32),
  role       text not null check (role in ('boss','deputy_boss','curator','high','senior')),
  parent_id  bigint references tree_nodes(id) on delete set null,
  position   integer not null default 0,
  created_at timestamptz not null default now(),
  check (parent_id is null or parent_id <> id)
);

create table videos (
  id          bigint generated always as identity primary key,
  user_id     bigint references users(id) on delete set null,
  title       text not null check (char_length(title) between 1 and 80),
  url         text not null check (char_length(url) <= 300),
  platform    text not null check (platform in ('youtube','tiktok')),
  kind        text not null check (kind in ('short','video')),
  external_id text,
  created_at  timestamptz not null default now()
);
create index videos_user_idx on videos (user_id);

create table messages (
  id         bigint generated always as identity primary key,
  user_id    bigint references users(id) on delete set null,
  body       text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index messages_user_time_idx on messages (user_id, created_at desc);

-- XP не хранится, а считается: удалённый арест сразу перестаёт давать очки.
create view user_stats with (security_invoker = true) as
select
  u.id as user_id,
  coalesce(a.n, 0)::int as arrests,
  coalesce(v.n, 0)::int as videos,
  coalesce(e.n, 0)::int as events,
  (coalesce(a.n, 0) * 10 + coalesce(v.n, 0) * 15 + coalesce(e.n, 0) * 5)::int as xp
from users u
left join (select officer_id, count(*) n from arrests where deleted_at is null group by officer_id) a on a.officer_id = u.id
left join (select user_id, count(*) n from videos group by user_id) v on v.user_id = u.id
left join (select user_id, count(*) n from event_attendees group by user_id) e on e.user_id = u.id;

-- Закрываем Supabase Data API (PostgREST): браузер не должен читать таблицы напрямую.
alter table users            enable row level security;
alter table sessions         enable row level security;
alter table auth_attempts    enable row level security;
alter table arrests          enable row level security;
alter table arrest_respects  enable row level security;
alter table events           enable row level security;
alter table event_attendees  enable row level security;
alter table tree_nodes       enable row level security;
alter table videos           enable row level security;
alter table messages         enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema public from anon';
    execute 'revoke all on all sequences in schema public from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on all tables in schema public from authenticated';
    execute 'revoke all on all sequences in schema public from authenticated';
  end if;
end $$;

-- Бакет для скринов в Supabase Storage (в обычном Postgres схемы storage нет — пропускаем).
do $$
begin
  if to_regclass('storage.buckets') is not null then
    execute $q$
      insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('arrests', 'arrests', true, 4194304, array['image/webp'])
      on conflict (id) do nothing
    $q$;
  end if;
end $$;
