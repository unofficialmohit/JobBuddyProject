import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite';
import pg from 'pg';
import * as schema from '@db/schema';

type Schema = typeof schema;
export type Db = PgDatabase<PgQueryResultHKT, Schema>;

/** `db` is what services use; `native` keeps the driver-specific type (needed by drizzle's migrators). */
export type DbHandle = { db: Db; close: () => Promise<void> } & (
  { kind: 'pglite'; native: PgliteDatabase<Schema> } | { kind: 'pg'; native: NodePgDatabase<Schema> }
);

/**
 * DATABASE_URL formats:
 *   postgresql://…               → Supabase / any Postgres (node-postgres, TLS)
 *   pglite:./.data/jobbuddy-dev → local file DB (dev, zero install)
 *   pglite:memory                → in-memory DB (tests)
 */
export function createDb(url: string): DbHandle {
  if (url.startsWith('pglite:')) {
    const target = url.slice('pglite:'.length);
    const inMemory = target === 'memory' || target === '';
    // PGlite creates the DB folder itself but not its parents (e.g. `.data/` on a fresh checkout).
    if (!inMemory) mkdirSync(dirname(target), { recursive: true });
    const client = inMemory ? new PGlite() : new PGlite(target);
    const native = drizzlePglite({ client, schema, casing: 'snake_case' });
    return { kind: 'pglite', native, db: native as unknown as Db, close: () => client.close() };
  }

  const pool = new pg.Pool({
    connectionString: url,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    // Supabase requires TLS. Its pooler uses Supabase's own CA, so certificate verification is off;
    // traffic is still encrypted. (Pin Supabase's CA here later if you want verification.)
    ssl: isLocalHost(url) ? undefined : { rejectUnauthorized: false },
  });
  const native = drizzlePg({ client: pool, schema, casing: 'snake_case' });
  return { kind: 'pg', native, db: native as unknown as Db, close: () => pool.end() };
}

function isLocalHost(url: string): boolean {
  try {
    return ['localhost', '127.0.0.1'].includes(new URL(url).hostname);
  } catch {
    return false;
  }
}
