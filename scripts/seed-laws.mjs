// Начальная загрузка законов из db/seed/laws (редакция Memphis + правила проекта).
//   node scripts/seed-laws.mjs          — записать в базу из DATABASE_URL
//   node scripts/seed-laws.mjs --sql    — вывести SQL (для SQL Editor в Supabase)
// Своды с тем же сервером и сокращением заменяются; остальные не трогаются.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import postgres from 'postgres';
import { parseLawText } from '../src/lib/laws-parse.ts';
import { requireDatabaseUrl } from './env.mjs';

const dir = path.resolve('db/seed/laws');
const manifest = JSON.parse(await readFile(path.join(dir, 'manifest.json'), 'utf8'));

const docs = [];
for (const m of manifest) {
  const articles = parseLawText(await readFile(path.join(dir, m.file), 'utf8'));
  if (articles.length === 0) throw new Error(`${m.file}: статьи не найдены`);
  docs.push({ ...m, articles });
}

if (process.argv.includes('--sql')) {
  const q = (s) => (s === null || s === undefined ? 'null' : `'${String(s).replace(/'/g, "''")}'`);
  const out = ['begin;'];
  for (const d of docs) {
    const where = `server = ${q(d.server)} and code = ${q(d.code)}`;
    out.push(
      `insert into law_docs (server, code, name, source_url, sort) values (${q(d.server)}, ${q(d.code)}, ${q(d.name)}, ${q(d.url)}, ${d.sort})\n` +
        `  on conflict (server, code) do update set name = excluded.name, source_url = excluded.source_url, sort = excluded.sort, updated_at = now();`,
      `delete from law_articles where doc_id = (select id from law_docs where ${where});`,
      `insert into law_articles (doc_id, pos, num, title, chapter, body)\nselect (select id from law_docs where ${where}), v.pos, v.num, v.title, v.chapter, v.body from (values\n` +
        d.articles.map((a, i) => `  (${i + 1}, ${q(a.num)}, ${q(a.title)}, ${q(a.chapter)}, ${q(a.body)})`).join(',\n') +
        `\n) as v(pos, num, title, chapter, body);`,
    );
  }
  out.push('commit;');
  process.stdout.write(out.join('\n') + '\n');
} else {
  const sql = postgres(requireDatabaseUrl(), { prepare: false, max: 1, onnotice: () => {} });
  try {
    for (const d of docs) {
      await sql.begin(async (tx) => {
        const [doc] = await tx`
          insert into law_docs (server, code, name, source_url, sort)
          values (${d.server}, ${d.code}, ${d.name}, ${d.url}, ${d.sort})
          on conflict (server, code) do update
            set name = excluded.name, source_url = excluded.source_url, sort = excluded.sort, updated_at = now()
          returning id`;
        await tx`delete from law_articles where doc_id = ${doc.id}`;
        const rows = d.articles.map((a, i) => ({ doc_id: doc.id, pos: i + 1, ...a }));
        for (let i = 0; i < rows.length; i += 500) {
          await tx`insert into law_articles ${tx(rows.slice(i, i + 500), 'doc_id', 'pos', 'num', 'title', 'chapter', 'body')}`;
        }
      });
      console.log(`✓ ${d.server} · ${d.code}: ${d.articles.length}`);
    }
  } finally {
    await sql.end();
  }
}
