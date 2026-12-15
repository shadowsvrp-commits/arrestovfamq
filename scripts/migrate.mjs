import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import postgres from 'postgres';
import { requireDatabaseUrl } from './env.mjs';

const sql = postgres(requireDatabaseUrl(), { prepare: false, max: 1, onnotice: () => {} });
const dir = path.resolve('db/migrations');

try {
  await sql`create table if not exists schema_migrations (
    name text primary key,
    applied_at timestamptz not null default now()
  )`;
  const done = new Set((await sql`select name from schema_migrations`).map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  let applied = 0;
  for (const file of files) {
    if (done.has(file)) continue;
    const body = await readFile(path.join(dir, file), 'utf8');
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`insert into schema_migrations (name) values (${file})`;
    });
    console.log(`✓ ${file}`);
    applied++;
  }
  console.log(applied ? `Готово: применено миграций — ${applied}.` : 'База уже в актуальном состоянии.');
} catch (err) {
  console.error('Миграция не удалась:', err.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
