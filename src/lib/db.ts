import 'server-only';
import postgres from 'postgres';

type Sql = postgres.Sql<Record<string, unknown>>;

const globalForDb = globalThis as unknown as { __arrestovSql?: Sql };

function createSql(): Sql {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL не задан. См. .env.example');
  return postgres(url, {
    prepare: false, // нужно для Supabase Transaction pooler
    // Supavisor в режиме транзакций не переносит конвейер (несколько запросов
    // подряд в одном соединении без ожидания ответа): запрос мог зависнуть
    // до таймаута функции. Один запрос на соединение за раз.
    ...({ max_pipeline: 1 } as object), // есть в postgres.js, но нет в его типах
    max: 8,
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {},
    types: {
      // bigint → number: id и счётчики не выйдут за 2^53
      bigint: { to: 20, from: [20], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
    },
  }) as unknown as Sql;
}

/** Ленивое подключение: при сборке база не нужна. */
export function db(): Sql {
  if (!globalForDb.__arrestovSql) globalForDb.__arrestovSql = createSql();
  return globalForDb.__arrestovSql;
}
