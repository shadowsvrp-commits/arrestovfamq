-- 017: внешность онлайн-персонажа Галактики (3D-редактор игры) — JSON, только вид.
-- На правила мира не влияет. Сервер проверяет форму и размер (src/lib/galaxy/rules.ts: cleanLook).
begin;
alter table galaxy_characters add column if not exists look jsonb
  check (look is null or (jsonb_typeof(look) = 'object' and pg_column_size(look) < 8192));
commit;
