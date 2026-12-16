import { createApp } from './app.js';
import { config } from './config.js';
import { migrate } from './db/migrate.js';

await migrate((m) => console.log(m));
const app = await createApp();
await app.listen(config.PORT);
console.log(`SHADER API слушает порт ${config.PORT}`);
