-- Реестр документов по серверам Majestic и разделам (суд, прокуратура…) и отметка «Исполнено».
alter table documents add column if not exists server text check (server is null or char_length(server) <= 40);
alter table documents add column if not exists section text check (section is null or char_length(section) <= 20);
alter table documents add column if not exists executed_at timestamptz;
alter table documents add column if not exists executed_by bigint references users(id) on delete set null;
alter table documents add column if not exists executed_note text check (executed_note is null or char_length(executed_note) <= 300);
create index if not exists documents_registry_idx on documents (server, section, created_at desc);
