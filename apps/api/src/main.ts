import { createCore } from '@jobbuddy/core';
import { createDb, runMigrations } from '@jobbuddy/db';
import { createApp } from '@api/app';
import { loadEnv } from '@api/env';
import { captureLogs, createLogBuffer } from '@api/system/logs';

// everything logged from here on is kept for Settings → System (secrets are removed first)
const logs = createLogBuffer();
logs.redactor.addEnv(process.env);
captureLogs(logs);

const env = loadEnv();
const handle = createDb(env.DATABASE_URL);

// Local PGlite DB migrates itself on start; Supabase is migrated explicitly with `yarn db:migrate:prod`.
if (env.AUTO_MIGRATE ?? handle.kind === 'pglite') await runMigrations(handle);

const core = createCore(handle.db, env.core);
const app = createApp(core, { webOrigin: env.WEB_ORIGIN, logs, logsEnabled: env.SYSTEM_LOGS === 'on' });
const scheduler = env.JOBS_SCHEDULER === 'on' ? core.startScheduler() : null;
const outreach = env.OUTREACH_SCHEDULER === 'on' ? core.startOutreachScheduler() : null;

const server = app.listen(env.PORT, env.HOST, () => {
  const providers = Object.keys(env.core.providerKeys);
  console.log(
    `[api] JobBuddy API on http://${env.HOST}:${env.PORT} · db=${handle.kind} · scheduler=${env.JOBS_SCHEDULER} · outreach=${env.OUTREACH_SCHEDULER} · env provider keys: ${providers.join(', ') || 'none'}`,
  );
});

const shutdown = async () => {
  scheduler?.stop();
  outreach?.stop();
  server.close();
  await handle.close();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
