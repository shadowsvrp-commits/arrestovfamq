-- Настройки сайта, которые меняет админ (например, ссылка на лаунчер).
create table settings (
  key        text primary key check (key ~ '^[a-z_]{1,40}$'),
  value      text not null check (char_length(value) <= 500),
  updated_at timestamptz not null default now()
);
alter table settings enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table settings from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table settings from authenticated';
  end if;
end $$;
