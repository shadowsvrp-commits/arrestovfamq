-- Удобство: чат с ответами, правкой и удалением, отметка прочитанного;
-- памятка с избранным, закреплёнными статьями и «чаще всего в семье».

-- ───────── Чат ─────────
alter table messages
  add column reply_to   bigint references messages(id) on delete set null,
  add column edited_at  timestamptz,
  add column deleted_at timestamptz,
  -- когда сообщение последний раз меняли (правка или удаление) — по нему поток рассылает изменения
  add column changed_at timestamptz;

-- Сообщение до 1000 символов; у удалённого текст стирается.
alter table messages drop constraint messages_body_check;
alter table messages add constraint messages_body_check check (
  (deleted_at is null and char_length(body) between 1 and 1000) or (deleted_at is not null and body = '')
);
create index messages_changed_idx on messages (changed_at) where changed_at is not null;
create index messages_reply_idx on messages (reply_to) where reply_to is not null;

-- До какого сообщения человек дочитал чат: по нему считаем непрочитанные.
create table chat_reads (
  user_id    bigint primary key references users(id) on delete cascade,
  last_id    bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- ───────── Памятка ─────────
-- Статья определяется сводом и номером: так избранное переживает перезагрузку свода.
create table law_favs (
  user_id    bigint not null references users(id) on delete cascade,
  code       text not null check (code ~ '^[A-Za-zА-Яа-яЁё0-9 .-]{1,16}$'),
  num        text not null check (char_length(num) between 1 and 24),
  created_at timestamptz not null default now(),
  primary key (user_id, code, num)
);

-- Кто какую статью открывал, копировал или отправлял — не чаще раза в день на человека.
-- «Чаще всего в семье» = сколько разных людей-дней за 30 дней.
create table law_hits (
  user_id bigint not null references users(id) on delete cascade,
  code    text not null check (code ~ '^[A-Za-zА-Яа-яЁё0-9 .-]{1,16}$'),
  num     text not null check (char_length(num) between 1 and 24),
  day     date not null default current_date,
  primary key (user_id, code, num, day)
);
create index law_hits_day_idx on law_hits (day);

-- Статьи, которые руководство закрепило в быстром доступе для всех.
create table law_pins (
  code       text not null check (code ~ '^[A-Za-zА-Яа-яЁё0-9 .-]{1,16}$'),
  num        text not null check (char_length(num) between 1 and 24),
  pinned_by  bigint references users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (code, num)
);

alter table chat_reads enable row level security;
alter table law_favs   enable row level security;
alter table law_hits   enable row level security;
alter table law_pins   enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table chat_reads, law_favs, law_hits, law_pins from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table chat_reads, law_favs, law_hits, law_pins from authenticated';
  end if;
end $$;
