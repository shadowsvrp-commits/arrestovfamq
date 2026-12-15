-- Реестр документов: зарегистрированный документ получает номер и QR-код со ссылкой на проверку.
-- Документ в реестре не меняется. Автор или модератор может его отозвать — страница покажет «ОТОЗВАН».
create table if not exists documents (
  id          bigint generated always as identity primary key,
  code        text not null unique check (code ~ '^[2-9A-HJ-NP-Z]{8}$'),
  author_id   bigint references users(id) on delete set null,
  tpl         text not null check (char_length(tpl) <= 20),
  style       text not null check (char_length(style) <= 20),
  title       text not null check (char_length(title) <= 240),
  data        jsonb not null check (octet_length(data::text) <= 32000),
  -- нарисованная подпись: data:image/png;base64, уже пережатая сервером
  signature   text check (signature is null or (signature like 'data:image/png;base64,%' and char_length(signature) <= 90000)),
  created_at  timestamptz not null default now(),
  revoked_at  timestamptz,
  revoked_by  bigint references users(id) on delete set null
);
create index if not exists documents_author_idx on documents (author_id, created_at desc);

alter table documents enable row level security;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table documents from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table documents from authenticated';
  end if;
end $$;
