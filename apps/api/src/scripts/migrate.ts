import { createDb, runMigrations } from '@jobbuddy/db';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set (check apps/api/.env or .env.production)');

const handle = createDb(url);
const target = handle.kind === 'pg' ? new URL(url).hostname : url;
console.log(`[migrate] applying migrations to ${target} …`);
await runMigrations(handle);
await handle.close();
console.log('[migrate] done');
