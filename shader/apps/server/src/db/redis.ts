import { Redis } from 'ioredis';
import { config } from '../config.js';

/** Коды подтверждения, черновики входа и счётчики попыток живут в Redis с ограниченным сроком. */
export const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 2, enableOfflineQueue: true });
