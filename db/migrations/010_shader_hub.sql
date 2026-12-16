-- SHADER внутри Arrestov: один аккаунт — «пропуск» к серверам и программам.
-- Серверы устроены как в Discord: категории, текстовые и голосовые каналы, роли с правами
-- (битовая маска), иерархия ролей, переопределения прав на каналах.
-- Автоматически выдаётся только @everyone; остальные роли выдают вручную (или берут сами в #give-roles).

create table sh_servers (
  id         bigint generated always as identity primary key,
  slug       text not null unique check (slug ~ '^[a-z0-9-]{2,32}$'),
  name       text not null check (char_length(name) between 2 and 40),
  about      text not null default '' check (char_length(about) <= 300),
  owner_id   bigint references users(id) on delete set null,
  -- новые участники SHADER попадают сюда сами
  auto_join  boolean not null default false,
  -- сюда сервер пишет журнал: роли, баны, каналы
  log_channel_id bigint,
  created_at timestamptz not null default now()
);

-- perms — биты прав (см. src/lib/shader/perms.ts). position: выше число — выше роль; у @everyone 0.
create table sh_roles (
  id          bigint generated always as identity primary key,
  server_id   bigint not null references sh_servers(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 32),
  color       text check (color ~ '^#[0-9a-f]{6}$'),
  perms       bigint not null default 0,
  position    int not null default 1,
  hoist       boolean not null default false,
  self_assign boolean not null default false,
  is_everyone boolean not null default false,
  created_at  timestamptz not null default now()
);
create index sh_roles_server_idx on sh_roles (server_id, position desc);
create unique index sh_roles_everyone_key on sh_roles (server_id) where is_everyone;

create table sh_members (
  server_id     bigint not null references sh_servers(id) on delete cascade,
  user_id       bigint not null references users(id) on delete cascade,
  joined_at     timestamptz not null default now(),
  timeout_until timestamptz,
  primary key (server_id, user_id)
);
create index sh_members_user_idx on sh_members (user_id);

create table sh_member_roles (
  server_id bigint not null,
  user_id   bigint not null,
  role_id   bigint not null references sh_roles(id) on delete cascade,
  primary key (server_id, user_id, role_id),
  foreign key (server_id, user_id) references sh_members(server_id, user_id) on delete cascade
);
create index sh_member_roles_role_idx on sh_member_roles (role_id);

create table sh_bans (
  server_id  bigint not null references sh_servers(id) on delete cascade,
  user_id    bigint not null references users(id) on delete cascade,
  by_id      bigint references users(id) on delete set null,
  reason     text not null default '' check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  primary key (server_id, user_id)
);

create table sh_channels (
  id         bigint generated always as identity primary key,
  server_id  bigint not null references sh_servers(id) on delete cascade,
  parent_id  bigint references sh_channels(id) on delete set null,
  kind       text not null check (kind in ('category', 'text', 'voice', 'roles')),
  name       text not null check (char_length(name) between 1 and 32),
  emoji      text not null default '' check (char_length(emoji) <= 8),
  topic      text not null default '' check (char_length(topic) <= 200),
  position   int not null default 0,
  created_at timestamptz not null default now()
);
create index sh_channels_server_idx on sh_channels (server_id, position);
alter table sh_servers add constraint sh_servers_log_fk foreign key (log_channel_id) references sh_channels(id) on delete set null;

-- Переопределения прав роли на канале (или категории). Канал без своих правил берёт правила категории.
create table sh_overwrites (
  channel_id bigint not null references sh_channels(id) on delete cascade,
  role_id    bigint not null references sh_roles(id) on delete cascade,
  allow      bigint not null default 0,
  deny       bigint not null default 0,
  primary key (channel_id, role_id)
);

-- user_id null — сообщение сервера (журнал, приветствие).
create table sh_messages (
  id         bigint generated always as identity primary key,
  channel_id bigint not null references sh_channels(id) on delete cascade,
  user_id    bigint references users(id) on delete set null,
  body       text not null check (char_length(body) between 1 and 2000),
  reply_to   bigint references sh_messages(id) on delete set null,
  created_at timestamptz not null default now(),
  edited_at  timestamptz,
  deleted_at timestamptz,
  changed_at timestamptz
);
create index sh_messages_channel_idx on sh_messages (channel_id, id);
create index sh_messages_changed_idx on sh_messages (channel_id, changed_at) where changed_at is not null;

create table sh_reads (
  user_id    bigint not null references users(id) on delete cascade,
  channel_id bigint not null references sh_channels(id) on delete cascade,
  last_id    bigint not null default 0,
  primary key (user_id, channel_id)
);

-- Кто сейчас в голосовом канале (один канал на человека). seen_at обновляет вкладка раз в ~10 с.
create table sh_voice (
  user_id    bigint primary key references users(id) on delete cascade,
  channel_id bigint not null references sh_channels(id) on delete cascade,
  muted      boolean not null default false,
  joined_at  timestamptz not null default now(),
  seen_at    timestamptz not null default now()
);
create index sh_voice_channel_idx on sh_voice (channel_id);

-- Сигналы WebRTC между участниками голосового канала (offer/answer/ice). Живут минуту.
create table sh_signals (
  id         bigint generated always as identity primary key,
  channel_id bigint not null references sh_channels(id) on delete cascade,
  from_id    bigint not null references users(id) on delete cascade,
  to_id      bigint not null references users(id) on delete cascade,
  kind       text not null check (kind in ('offer', 'answer', 'ice', 'bye')),
  payload    text not null check (char_length(payload) <= 20000),
  created_at timestamptz not null default now()
);
create index sh_signals_to_idx on sh_signals (to_id, id);

-- Программы SHADER: веб-разделы, загрузки, «скоро».
create table sh_apps (
  id         bigint generated always as identity primary key,
  slug       text not null unique check (slug ~ '^[a-z0-9-]{2,32}$'),
  name       text not null check (char_length(name) between 2 and 40),
  tagline    text not null default '' check (char_length(tagline) <= 80),
  about      text not null default '' check (char_length(about) <= 400),
  kind       text not null check (kind in ('web', 'download', 'launcher', 'soon')),
  url        text not null default '' check (char_length(url) <= 500),
  icon       text not null default 'app' check (char_length(icon) <= 24),
  position   int not null default 0,
  enabled    boolean not null default true,
  created_at timestamptz not null default now()
);

-- ── Сервер по умолчанию: структура как на фото ──
do $$
declare
  srv bigint; everyone bigint; r_admin bigint; r_mod bigint; r_high bigint; r_ann bigint; r_evt bigint;
  c_info bigint; c_main bigint; c_high bigint; c_logs bigint; c_nav bigint; c_tmp bigint;
  -- биты: VIEW 1, SEND 2, MANAGE_MESSAGES 4, CONNECT 8, SPEAK 16, MANAGE_CHANNELS 32, MANAGE_ROLES 64,
  --       MODERATE 128, BAN 256, MANAGE_SERVER 512, ADMIN 1024
begin
  insert into sh_servers (slug, name, about, owner_id, auto_join)
  values ('frikatura', 'ФРИКАТУРА', 'Общий сервер SHADER: новости, правила, флуд и голосовые.',
          (select id from users where lower(nick) = 'shadows' limit 1), true)
  returning id into srv;

  insert into sh_roles (server_id, name, perms, position, is_everyone) values (srv, '@everyone', 27, 0, true) returning id into everyone;
  insert into sh_roles (server_id, name, color, perms, position, hoist) values (srv, 'Администратор', '#e5484d', 1024, 50, true) returning id into r_admin;
  insert into sh_roles (server_id, name, color, perms, position, hoist) values (srv, 'Модератор', '#3e9bff', 388, 40, true) returning id into r_mod;
  insert into sh_roles (server_id, name, color, perms, position, hoist) values (srv, 'Старший', '#f5b041', 0, 30, true) returning id into r_high;
  insert into sh_roles (server_id, name, color, perms, position, self_assign) values (srv, 'Оповещения', '#9aa3ad', 0, 10, true) returning id into r_ann;
  insert into sh_roles (server_id, name, color, perms, position, self_assign) values (srv, 'Ивенты', '#8e7cff', 0, 9, true) returning id into r_evt;

  -- без категории: только модераторам
  insert into sh_channels (server_id, kind, name, emoji, topic, position) values (srv, 'text', 'moderator-only', '', 'Только для модераторов', 0) returning id into c_tmp;
  insert into sh_overwrites values (c_tmp, everyone, 0, 1), (c_tmp, r_mod, 3, 0);
  insert into sh_channels (server_id, kind, name, topic, position) values (srv, 'text', 'logs', 'Журнал сервера: роли, баны, каналы', 1) returning id into c_logs;
  insert into sh_overwrites values (c_logs, everyone, 0, 3), (c_logs, r_mod, 1, 0);
  insert into sh_channels (server_id, kind, name, topic, position) values (srv, 'text', 'ticket-logs', 'Обращения и ответы', 2) returning id into c_tmp;
  insert into sh_overwrites values (c_tmp, everyone, 0, 3), (c_tmp, r_mod, 1, 0);
  update sh_servers set log_channel_id = c_logs where id = srv;

  -- •информация•: читают все, пишут администраторы
  insert into sh_channels (server_id, kind, name, position) values (srv, 'category', '•информация•', 10) returning id into c_info;
  insert into sh_overwrites values (c_info, everyone, 0, 2);
  insert into sh_channels (server_id, parent_id, kind, name, emoji, topic, position) values
    (srv, c_info, 'roles', 'give-roles', '📞', 'Возьмите роли, которые нужны', 11),
    (srv, c_info, 'text', 'новости', '📝', 'Главные новости', 12),
    (srv, c_info, 'text', 'правила', '📑', 'Правила сервера', 13),
    (srv, c_info, 'text', 'media', '🎥', 'Видео и стримы', 14),
    (srv, c_info, 'text', 'оповещения', '📢', 'Важные оповещения', 15);
  insert into sh_channels (server_id, parent_id, kind, name, emoji, topic, position) values
    (srv, c_info, 'text', 'навигация', '📜', 'Что где находится', 16) returning id into c_nav;

  -- •фрикатура мейн•: общение
  insert into sh_channels (server_id, kind, name, position) values (srv, 'category', '•фрикатура мейн•', 20) returning id into c_main;
  insert into sh_channels (server_id, parent_id, kind, name, emoji, topic, position) values
    (srv, c_main, 'text', 'новости', '🌕', 'Новости сервера', 21) returning id into c_tmp;
  insert into sh_overwrites values (c_tmp, everyone, 0, 2);
  insert into sh_channels (server_id, parent_id, kind, name, emoji, topic, position) values
    (srv, c_main, 'text', 'tags', '🚨', 'Теги и упоминания', 22),
    (srv, c_main, 'text', 'флуд', '🌍', 'Общий чат', 23),
    (srv, c_main, 'text', 'альбом', '❤️', 'Лучшие моменты', 24),
    (srv, c_main, 'voice', 'voice1', '🔊', '', 25),
    (srv, c_main, 'voice', 'voice2', '🔊', '', 26),
    (srv, c_main, 'voice', 'voice3', '🔊', '', 27);

  -- •для старших•: видят только «Старший» (и администраторы)
  insert into sh_channels (server_id, kind, name, position) values (srv, 'category', '•для старших•', 30) returning id into c_high;
  insert into sh_overwrites values (c_high, everyone, 0, 9), (c_high, r_high, 9, 0);
  insert into sh_channels (server_id, parent_id, kind, name, emoji, topic, position) values
    (srv, c_high, 'text', 'новости-high', '', 'Новости для старших', 31) returning id into c_tmp;
  insert into sh_overwrites values (c_tmp, everyone, 0, 11), (c_tmp, r_high, 1, 0);
  insert into sh_channels (server_id, parent_id, kind, name, emoji, topic, position) values
    (srv, c_high, 'text', 'чатhigh', '', 'Чат старших', 32),
    (srv, c_high, 'voice', 'HIGH 1', '🔊', '', 33),
    (srv, c_high, 'voice', 'HIGH 2', '🔊', '', 34);

  insert into sh_messages (channel_id, body) values (c_nav,
    'Добро пожаловать в SHADER! Ваш аккаунт Arrestov — пропуск сюда и в другие программы.' || chr(10) ||
    '• #give-roles — возьмите роли «Оповещения» и «Ивенты».' || chr(10) ||
    '• #флуд — общий чат, голосовые voice1–voice3 — общение голосом.' || chr(10) ||
    '• Разделы «для старших» открываются с ролью «Старший» — её выдают вручную.');

  -- все, кто уже есть (кроме заблокированных), — участники; владелец — администратор
  insert into sh_members (server_id, user_id) select srv, id from users where banned_at is null on conflict do nothing;
  insert into sh_member_roles (server_id, user_id, role_id)
    select srv, s.owner_id, r_admin from sh_servers s where s.id = srv and s.owner_id is not null
      and exists (select 1 from sh_members m where m.server_id = srv and m.user_id = s.owner_id);

  insert into sh_apps (slug, name, tagline, about, kind, url, icon, position) values
    ('arrestov', 'Arrestov famq', 'Сайт семьи на Majestic RP', 'Дела, состав, законы, документы и чат семьи — с тем же аккаунтом.', 'web', '/', 'arrestov', 0),
    ('launcher', 'Лаунчер Arrestov', 'Приложение для Windows', 'Сайт и SHADER в отдельном окне, сам обновляется.', 'launcher', '', 'download', 1),
    ('shader-desktop', 'SHADER Desktop', 'Приложение SHADER', 'Голос, серверы и программы в одном приложении для Windows и macOS.', 'soon', '', 'bat', 2);
end $$;

-- Data API Supabase закрыт для новых таблиц так же, как для остальных.
alter table sh_servers      enable row level security;
alter table sh_roles        enable row level security;
alter table sh_members      enable row level security;
alter table sh_member_roles enable row level security;
alter table sh_bans         enable row level security;
alter table sh_channels     enable row level security;
alter table sh_overwrites   enable row level security;
alter table sh_messages     enable row level security;
alter table sh_reads        enable row level security;
alter table sh_voice        enable row level security;
alter table sh_signals      enable row level security;
alter table sh_apps         enable row level security;
do $$
declare t text := 'sh_servers, sh_roles, sh_members, sh_member_roles, sh_bans, sh_channels, sh_overwrites, sh_messages, sh_reads, sh_voice, sh_signals, sh_apps';
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on table ' || t || ' from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke all on table ' || t || ' from authenticated';
  end if;
end $$;
