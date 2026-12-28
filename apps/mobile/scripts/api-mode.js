#!/usr/bin/env node
/**
 * Chooses where the app's backend runs, at build time:
 *   local → the API runs inside the app (Node.js 24); the app calls LOCAL_API_URL (127.0.0.1)
 *   live  → no Node.js in the app (smaller APK); the app calls LIVE_API_URL
 *
 * Usage: node scripts/api-mode.js <local|live>
 * Writes (both git-ignored):
 *   .env.build      read by Babel (ENVFILE=.env.build) when the bundle is built
 *   .api-mode.json  read by react-native.config.js, which links nodejs-mobile-react-native-reborn only in local mode
 * In local mode it also bundles the server (scripts/build-backend.mjs).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const mode = process.argv[2];
if (!['local', 'live'].includes(mode)) {
  console.error('Usage: node scripts/api-mode.js <local|live>');
  process.exit(1);
}

function readEnv(file) {
  if (!fs.existsSync(file)) return {};
  return Object.fromEntries(
    fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .map(l => l.trim())
      .filter(l => l && !l.startsWith('#') && l.includes('='))
      .map(l => {
        const i = l.indexOf('=');
        return [
          l.slice(0, i).trim(),
          l
            .slice(i + 1)
            .trim()
            .replace(/^['"]|['"]$/g, ''),
        ];
      }),
  );
}

const fail = msg => {
  console.error(`✖ ${msg}`);
  process.exit(1);
};

const env = readEnv(path.join(root, '.env'));
const urlKey = mode === 'local' ? 'LOCAL_API_URL' : 'LIVE_API_URL';
const url = env[urlKey];
if (!url) fail(`${urlKey} is missing in apps/mobile/.env (see .env.example).`);
let parsed;
try {
  parsed = new URL(url);
} catch {
  fail(`${urlKey} is not a valid URL.`);
}
if (mode === 'local' && !['127.0.0.1', 'localhost'].includes(parsed.hostname))
  fail('LOCAL_API_URL must point to 127.0.0.1 (the server runs inside the phone).');

const lines = [`API_MODE=${mode}`, `API_URL=${url.replace(/\/+$/, '')}`, `LIVE_API_URL=${env.LIVE_API_URL ?? ''}`];

if (mode === 'local') {
  // Server settings for the embedded API. They end up inside the APK (accepted for a private app, PLAN §3).
  const need = ['DATABASE_URL', 'JWT_SECRET', 'ENCRYPTION_KEY'];
  for (const k of need) if (!env[k]) fail(`${k} is missing in apps/mobile/.env (needed in local mode).`);
  if (Buffer.from(env.ENCRYPTION_KEY, 'base64').length !== 32) fail('ENCRYPTION_KEY must be 32 bytes, base64.');
  if (env.JWT_SECRET.length < 32) fail('JWT_SECRET must be at least 32 characters.');
  const server = { PORT: String(Number(parsed.port) || 80) };
  // Only server settings go in. Provider API keys (job search, email finders) never do: each user adds
  // their own in Settings → API keys, so a published APK carries nobody's keys.
  const serverSettings = [
    'DATABASE_URL',
    'JWT_SECRET',
    'ENCRYPTION_KEY',
    'ACCESS_TOKEN_TTL_SEC',
    'REFRESH_TOKEN_TTL_DAYS',
    'JOBS_SCHEDULER',
    'OUTREACH_SCHEDULER',
  ];
  for (const k of serverSettings) if (env[k]) server[k] = env[k];
  const skipped = Object.keys(env).filter(k => env[k] && !serverSettings.includes(k) && !k.endsWith('_API_URL'));
  if (skipped.length)
    console.log(`Not built into the app (users add their own keys in Settings): ${skipped.join(', ')}`);
  lines.push(`EMBEDDED_ENV=${Buffer.from(JSON.stringify(server)).toString('base64')}`);
}
fs.writeFileSync(path.join(root, '.env.build'), lines.join('\n') + '\n', { mode: 0o600 });

// native linking switch; the RN Gradle plugin caches autolinking, so clear it when the mode changes
const modeFile = path.join(root, '.api-mode.json');
const previous = fs.existsSync(modeFile) ? JSON.parse(fs.readFileSync(modeFile, 'utf8')).mode : null;
fs.writeFileSync(modeFile, JSON.stringify({ mode }, null, 2) + '\n');
if (previous !== mode) {
  for (const dir of ['android/build/generated/autolinking', 'android/app/build/generated/autolinking'])
    fs.rmSync(path.join(root, dir), { recursive: true, force: true });
}

// Babel inlines .env.build values into the bundle; Metro's cache would keep the old ones
for (const name of fs.readdirSync(os.tmpdir()))
  if (name.startsWith('metro-')) fs.rmSync(path.join(os.tmpdir(), name), { recursive: true, force: true });

if (mode === 'local') {
  const usesPglite = env.DATABASE_URL.startsWith('pglite:');
  execFileSync(process.execPath, [path.join(__dirname, 'build-backend.mjs'), usesPglite ? '--pglite' : '--pg'], {
    cwd: root,
    stdio: 'inherit',
  });
} else {
  fs.rmSync(path.join(root, 'nodejs-assets/nodejs-project'), { recursive: true, force: true });
}

const db = mode === 'local' ? (env.DATABASE_URL.startsWith('pglite:') ? ' · PGlite on the phone' : ' · Postgres') : '';
console.log(`✔ API mode: ${mode} → ${url}${mode === 'local' ? ' (server inside the app' + db + ')' : ''}`);
