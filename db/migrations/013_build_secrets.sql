-- 013: ключи для сборок приложений (подпись SHADER для Android).
-- Читает только сервер сайта; выдаёт их маршрут /api/build/android-key сборке GitHub Actions по её OIDC-токену.
begin;

create table if not exists build_secrets (
  name       text primary key check (name ~ '^[a-z0-9-]{2,40}$'),
  value      jsonb not null,
  created_at timestamptz not null default now()
);

alter table build_secrets enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table build_secrets from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table build_secrets from authenticated';
  end if;
end $$;

commit;
