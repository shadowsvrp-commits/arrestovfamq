-- SHADER без Arrestov: убираем раздел старого сайта из каталога и имя Arrestov из встроенных текстов.
-- Описания программ и серверов не меняем.
begin;

delete from sh_apps where slug = 'arrestov';

update sh_apps set name = 'Лаунчер SHADER' where slug = 'launcher' and name = 'Лаунчер Arrestov';

-- Приветствие на общем сервере: только убираем имя.
update sh_messages
   set body = replace(body, 'Ваш аккаунт Arrestov — пропуск', 'Ваш аккаунт — пропуск')
 where body like '%Ваш аккаунт Arrestov — пропуск%';

commit;
