// Подхватываем .env.local / .env для локального запуска скриптов (на Vercel переменные уже заданы).
for (const file of ['.env.local', '.env']) {
  try {
    process.loadEnvFile(file);
  } catch {
    // файла нет — это нормально
  }
}

export function requireDatabaseUrl() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('Не задан DATABASE_URL (см. .env.example).');
    process.exit(1);
  }
  return url;
}
