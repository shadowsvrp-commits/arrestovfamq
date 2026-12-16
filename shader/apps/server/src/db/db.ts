import postgres from 'postgres';
import { config } from '../config.js';

/** Одно подключение к базе на процесс. Запросы — только с параметрами (tagged template). */
export const sql = postgres(config.DATABASE_URL, {
  max: 10,
  idle_timeout: 30,
  onnotice: () => {},
  types: { bigint: postgres.BigInt },
});

/** bigint из базы приходит как BigInt — в JSON и коде используем number (id не превысят 2^53). */
export const num = (v: bigint | number | string) => Number(v);
