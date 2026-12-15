-- Кого задержали и как/за что. У старых дел поля пустые.
alter table arrests
  add column suspect_name text check (suspect_name is null or char_length(suspect_name) between 2 and 40),
  add column reason       text check (reason is null or char_length(reason) between 2 and 200);
