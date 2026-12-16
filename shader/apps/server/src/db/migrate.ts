import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sql } from './db.js';

const dir = fileURLToPath(new URL('../../../migrations/', import.meta.url));

/** Применяет новые файлы migrations/*.sql по порядку, каждый в своей транзакции. */
export async function migrate(log = console.log) {
  await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
  await sql`select pg_advisory_lock(7461001)`;
  try {
    const done = new Set((await sql<{ name: string }[]>`select name from schema_migrations`).map((r) => r.name));
    for (const name of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
      if (done.has(name)) continue;
      const text = readFileSync(dir + name, 'utf8');
      await sql.begin(async (tx) => {
        await tx.unsafe(text);
        await tx`insert into schema_migrations (name) values (${name})`;
      });
      log(`миграция ${name} применена`);
    }
  } finally {
    await sql`select pg_advisory_unlock(7461001)`;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  migrate()
    .then(() => sql.end())
    .catch(async (e) => {
      console.error(e);
      await sql.end();
      process.exit(1);
    });
}
