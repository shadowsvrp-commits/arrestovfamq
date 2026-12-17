-- 016: выпуски игр для магазина в лаунчере SHADER.
-- Установщик лежит в закрытом хранилище частями (до 45 МБ каждая); скачать его можно только по временной
-- ссылке, которую сайт выдаёт тем, у кого есть доступ к игре (пока — закрытый тест для администрации 5+).
begin;

create table if not exists game_releases (
  game         text not null check (game ~ '^[a-z0-9-]{2,32}$'),
  version      text not null check (version ~ '^\d{1,4}\.\d{1,4}\.\d{1,4}$'),
  status       text not null default 'uploading' check (status in ('uploading', 'live')),
  manifest     jsonb not null check (octet_length(manifest::text) <= 2000000),
  parts        jsonb not null,
  run_id       text,
  created_at   timestamptz not null default now(),
  published_at timestamptz,
  primary key (game, version)
);
create index if not exists game_releases_live_idx on game_releases (game, published_at desc) where status = 'live';

alter table game_releases enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table game_releases from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table game_releases from authenticated';
  end if;
end $$;

-- Ключи игры, выданные лаунчером, помечаем отдельно от входа по коду.
alter table game_links add column if not exists via text not null default 'code' check (via in ('code', 'launcher'));

commit;
