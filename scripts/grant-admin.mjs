// Выдать существующему аккаунту высший уровень админки (7 · Management): npm run admin:grant -- Ник
import postgres from 'postgres';
import { requireDatabaseUrl } from './env.mjs';

const nick = process.argv[2];
if (!nick) {
  console.error('Укажите ник: npm run admin:grant -- Ник');
  process.exit(1);
}

const sql = postgres(requireDatabaseUrl(), { prepare: false, max: 1 });
try {
  const rows = await sql`update users set staff_level = 7 where lower(nick) = lower(${nick}) returning nick`;
  if (rows.length === 0) {
    console.error(`Аккаунт «${nick}» не найден. Сначала зарегистрируйтесь на сайте.`);
    process.exitCode = 1;
  } else {
    console.log(`Готово: ${rows[0].nick} теперь Management (уровень 7).`);
  }
} finally {
  await sql.end();
}
