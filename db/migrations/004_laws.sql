-- Памятка по законам: своды по серверам и их статьи.
-- server — название сервера из списка или «Все сервера» для правил проекта (ОПП, ПГС),
-- которые одинаковы везде. Если у сервера своего свода нет, сайт показывает базовую редакцию.

create table law_docs (
  id         bigint generated always as identity primary key,
  server     text not null check (server in (
               'New York','Detroit','Chicago','San Francisco','Atlanta','San Diego',
               'Los Angeles','Miami','Las Vegas','Washington','Dallas','Boston',
               'Houston','Seattle','Phoenix','Denver','Portland','Orlando','Memphis','Все сервера')),
  code       text not null check (code ~ '^[A-Za-zА-Яа-яЁё0-9 .-]{1,16}$'),
  name       text not null check (char_length(name) between 1 and 160),
  source_url text check (source_url is null or (char_length(source_url) <= 500 and source_url ~ '^https://')),
  sort       int not null default 100,
  updated_at timestamptz not null default now(),
  updated_by bigint references users(id) on delete set null,
  unique (server, code)
);

create table law_articles (
  id      bigint generated always as identity primary key,
  doc_id  bigint not null references law_docs(id) on delete cascade,
  pos     int not null,
  num     text not null check (char_length(num) between 1 and 24),
  title   text not null default '' check (char_length(title) <= 600),
  chapter text not null default '' check (char_length(chapter) <= 300),
  body    text not null default '' check (char_length(body) <= 20000),
  unique (doc_id, pos)
);

alter table law_docs     enable row level security;
alter table law_articles enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table law_docs, law_articles from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table law_docs, law_articles from authenticated';
  end if;
end $$;
