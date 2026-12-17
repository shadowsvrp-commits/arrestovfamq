-- 014: аватарки серверов SHADER и личные сообщения.
begin;

alter table sh_servers add column if not exists icon_path text check (icon_path ~ '^[a-z0-9-]{8,64}\.webp$');

-- Переписка двух человек. Пара хранится упорядоченно (user_a < user_b), поэтому на двоих ровно одна переписка.
create table if not exists sh_dm_threads (
  id       bigint generated always as identity primary key,
  user_a   bigint not null references users(id) on delete cascade,
  user_b   bigint not null references users(id) on delete cascade,
  a_read   bigint not null default 0,
  b_read   bigint not null default 0,
  last_at  timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (user_a < user_b),
  unique (user_a, user_b)
);
create index if not exists sh_dm_threads_b on sh_dm_threads (user_b, last_at desc);
create index if not exists sh_dm_threads_a on sh_dm_threads (user_a, last_at desc);

create table if not exists sh_dm_messages (
  id         bigint generated always as identity primary key,
  thread_id  bigint not null references sh_dm_threads(id) on delete cascade,
  user_id    bigint not null references users(id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  edited_at  timestamptz,
  deleted_at timestamptz
);
create index if not exists sh_dm_messages_thread on sh_dm_messages (thread_id, id);
create index if not exists sh_dm_messages_user on sh_dm_messages (user_id, created_at);

alter table sh_dm_threads  enable row level security;
alter table sh_dm_messages enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table sh_dm_threads, sh_dm_messages from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table sh_dm_threads, sh_dm_messages from authenticated';
  end if;
end $$;

commit;
