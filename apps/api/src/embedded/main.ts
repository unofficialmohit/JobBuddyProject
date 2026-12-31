import { flushCompileCache } from 'node:module';
import path from 'node:path';
import { app as phone, channel } from 'nodejs-mobile-react-native-reborn/rn-bridge';
import { createCore, type CoreDeps } from '@jobbuddy/core';
import { createDb, runMigrations } from '@jobbuddy/db';
import { createApp } from '@api/app';
import { ensureDnsServers } from '@api/embedded/dns';
import { loadEnv } from '@api/env';
import { captureLogs, createLogBuffer } from '@api/system/logs';

/**
 * Entry for the server inside the phone app. Secrets never travel on the command line: the app sends them in
 * the first bridge message ({ type: 'start', env }), and this process answers 'ready' or 'fatal'.
 * Bound to 127.0.0.1 only, so nothing on the Wi-Fi can reach it.
 */
const send = (msg: Record<string, unknown>) => channel.send(JSON.stringify(msg));
let state: 'idle' | 'booting' | 'ready' = 'idle';

// kept for Settings → System; the app's secrets arrive with the start message and are added to the redactor then
const logs = createLogBuffer();
captureLogs(logs);
ensureDnsServers();

// An error that escapes would end Node.js, and it cannot start again until the app is closed and reopened.
// Log it for Settings → System and keep serving; a single failed request or lookup must not take the server down.
process.on('uncaughtException', err => console.error('[server] uncaught error:', err));
process.on('unhandledRejection', reason => console.error('[server] unhandled rejection:', reason));

/** The app's hidden browser: one request over the bridge, answered by a 'browse-result' message. */
const BROWSE_TIMEOUT_MS = 40_000;
const browsing = new Map<string, { resolve: (body: string) => void; reject: (e: Error) => void }>();
let browseSeq = 0;
/** `match`: the network response to return; without it, the page itself. */
function browse(url: string, match?: string): Promise<string> {
  const id = `b${++browseSeq}`;
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      browsing.delete(id);
      reject(new Error('The in-app browser did not answer in time.'));
    }, BROWSE_TIMEOUT_MS);
    browsing.set(id, {
      resolve: body => (clearTimeout(timer), resolve(body)),
      reject: e => (clearTimeout(timer), reject(e)),
    });
    send({ type: 'browse', id, url, match });
  });
}
const browser: CoreDeps['browser'] = { fetchCaptured: browse, fetchPage: url => browse(url) };

async function boot(source: Record<string, string>) {
  logs.redactor.addEnv(source);
  const dataDir = phone.datadir();
  // a relative PGlite path lives in the app's private data folder
  const url = source.DATABASE_URL ?? '';
  const databaseUrl = url.startsWith('pglite:./') ? `pglite:${path.join(dataDir, url.slice('pglite:./'.length))}` : url;
  const env = loadEnv({ ...source, DATABASE_URL: databaseUrl, HOST: '127.0.0.1', NODE_ENV: 'production' });

  const handle = createDb(env.DATABASE_URL);
  // the bundle ships the SQL migrations next to main.js; Supabase migrates the same way the laptop does
  await runMigrations(handle, path.join(__dirname, 'migrations'));

  const core = createCore(handle.db, env.core, { browser });
  const app = createApp(core, { webOrigin: 'http://127.0.0.1', logs, logsEnabled: env.SYSTEM_LOGS === 'on' });
  if (env.JOBS_SCHEDULER === 'on') core.startScheduler();
  if (env.OUTREACH_SCHEDULER === 'on') core.startOutreachScheduler();

  await new Promise<void>((resolve, reject) => {
    const server = app.listen(env.PORT, '127.0.0.1', () => resolve());
    server.on('error', reject);
  });
  state = 'ready';
  send({ type: 'ready', port: env.PORT, db: handle.kind });
  // Node.js keeps its compiled code for the next start, but writes it only when it exits, and Android and iOS never let
  // it: write it now, after the first screen has its answers.
  setTimeout(flushCompileCache, 5_000);
}

channel.on('message', (raw: string) => {
  let msg: { type?: string; env?: Record<string, string>; id?: string; ok?: boolean; body?: string; error?: string };
  try {
    msg = JSON.parse(raw) as typeof msg;
  } catch {
    return;
  }
  if (msg.type === 'browse-result' && msg.id) {
    const waiting = browsing.get(msg.id);
    browsing.delete(msg.id);
    if (msg.ok && typeof msg.body === 'string') waiting?.resolve(msg.body);
    else waiting?.reject(new Error(msg.error ?? 'The in-app browser failed.'));
    return;
  }
  if (msg.type !== 'start' || !msg.env) return;
  // the app may ask again (JS reload, or its first message raced the boot): answer only once really up
  if (state === 'ready') return send({ type: 'ready' });
  if (state === 'booting') return;
  state = 'booting';
  boot(msg.env).catch((e: unknown) => {
    state = 'idle';
    // the message names what failed; it never includes the env values
    send({ type: 'fatal', error: e instanceof Error ? e.message : String(e) });
  });
});

send({ type: 'booted' });
