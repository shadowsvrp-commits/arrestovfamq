-- Привязка аккаунта Discord: аватар и имя можно подтянуть оттуда.
-- Один Discord — один аккаунт. У заблокированного аккаунта Discord остаётся привязанным,
-- поэтому завести с ним новый аккаунт не выйдет.
alter table users
  add column discord_id        text check (discord_id is null or discord_id ~ '^[0-9]{5,25}$'),
  add column discord_username  text check (discord_username is null or char_length(discord_username) <= 40),
  add column discord_name      text check (discord_name is null or char_length(discord_name) <= 64),
  add column discord_linked_at timestamptz;
create unique index users_discord_id_key on users (discord_id) where discord_id is not null;
