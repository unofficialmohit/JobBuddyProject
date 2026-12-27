import crypto from 'node:crypto';
import { inArray, like } from 'drizzle-orm';
import request from 'supertest';
import { createCore, type CoreConfig, type CoreDeps } from '@jobbuddy/core';
import { createDb, runMigrations, users, userSettings } from '@jobbuddy/db';
import { createApp, type AppOptions } from '@api/app';

/**
 * Test app on an in-memory PGlite DB by default.
 * Set TEST_DATABASE_URL to run the same tests against Supabase (users are prefixed and deleted afterwards).
 */
export async function createTestApp(
  envProviderKeys: Record<string, Record<string, string>> = {},
  deps: CoreDeps = {},
  scraper?: CoreConfig['scraper'],
  appOptions: Partial<AppOptions> = {},
) {
  const url = process.env.TEST_DATABASE_URL || 'pglite:memory';
  const handle = createDb(url);
  await runMigrations(handle);
  const encryptionKey = crypto.randomBytes(32);
  const core = createCore(
    handle.db,
    {
      encryptionKey,
      jwtSecret: crypto.randomBytes(48).toString('base64'),
      accessTokenTtlSec: 900,
      refreshTokenTtlDays: 30,
      providerKeys: envProviderKeys,
      ...(scraper ? { scraper } : {}),
    },
    // a refresh starts the scan of every company site: tests that want one pass their own few sites
    { log: () => {}, companySites: [], ...deps },
  );
  const app = createApp(core, { webOrigin: 'http://localhost:3000', rateLimit: false, log: () => {}, ...appOptions });
  const prefix = `test-${crypto.randomBytes(4).toString('hex')}-`;

  return {
    http: request(app),
    core,
    db: handle.db,
    kind: handle.kind,
    encryptionKey,
    email: (name: string) => `${prefix}${name}@example.com`,
    async rawSettings(userId: string) {
      const rows = await handle.db
        .select()
        .from(userSettings)
        .where(inArray(userSettings.userId, [userId]));
      return rows[0];
    },
    async cleanup() {
      await handle.db.delete(users).where(like(users.email, `${prefix}%`));
      await handle.close();
    },
  };
}

export type TestApp = Awaited<ReturnType<typeof createTestApp>>;

export async function signup(t: TestApp, name = 'mohit', password = 'correct-horse-battery') {
  const res = await t.http.post('/api/v1/auth/signup').send({ email: t.email(name), password });
  if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
  return {
    userId: res.body.user.id as string,
    access: res.body.tokens.accessToken as string,
    refresh: res.body.tokens.refreshToken as string,
    email: t.email(name),
    password,
  };
}
