// Phase 0 spike: prove the JobBuddy backend stack runs inside the phone (nodejs-mobile, Node 18).
// Node 18 runtime shims (Node 20+ has these as globals)
if (!globalThis.crypto) globalThis.crypto = require('crypto').webcrypto;

const rn = require('rn-bridge');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const tls = require('tls');

// port comes from LOCAL_API_URL via nodejs.startWithArgs('main.js --port=NNNN')
const PORT = Number((process.argv.find(a => a.startsWith('--port=')) || '').split('=')[1]) || 4000;
const log = (...a) => console.log('[spike]', ...a);
const results = {};

async function check(name, fn) {
  const t = Date.now();
  try {
    const detail = await fn();
    results[name] = { ok: true, ms: Date.now() - t, detail };
  } catch (e) {
    results[name] = { ok: false, ms: Date.now() - t, error: String((e && e.stack) || e).slice(0, 600) };
  }
  log(name, JSON.stringify(results[name]));
}

async function runChecks() {
  const dataDir = rn.app.datadir();

  await check('node', async () => ({
    version: process.version, arch: process.arch, fetch: typeof fetch,
    icu: process.versions.icu || 'none', unicode: process.versions.unicode || 'none',
    hasIntl: typeof Intl !== 'undefined',
    unicodePropertyRegex: (() => { try { new RegExp('\\p{L}', 'u'); return true; } catch { return false; } })(),
  }));

  await check('regex_transpiled', async () => ({
    idStart: /^[$_\p{ID_Start}]$/u.test('a'),
    diacritic: 'é'.normalize('NFD').replace(/\p{Diacritic}/gu, ''),
  }));

  await check('crypto_aes_gcm', async () => {
    const key = crypto.randomBytes(32), iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([c.update('app-password-123'), c.final()]);
    const tag = c.getAuthTag();
    const d = crypto.createDecipheriv('aes-256-gcm', key, iv); d.setAuthTag(tag);
    return Buffer.concat([d.update(enc), d.final()]).toString();
  });

  await check('bcryptjs', async () => {
    const bcrypt = require('bcryptjs');
    const h = await bcrypt.hash('secret', 10);
    return { verified: await bcrypt.compare('secret', h) };
  });

  await check('pglite', async () => {
    const { PGlite } = require('@electric-sql/pglite');
    const dir = path.join(dataDir, 'pgdata');
    const db = new PGlite(dir);
    await db.exec('CREATE TABLE IF NOT EXISTS boots (id serial primary key, at timestamptz default now())');
    await db.query('INSERT INTO boots DEFAULT VALUES');
    const r = await db.query('SELECT count(*)::int AS n FROM boots');
    await db.close();
    return { bootsPersisted: r.rows[0].n, dir };
  });

  await check('drizzle_pglite', async () => {
    const { PGlite } = require('@electric-sql/pglite');
    const { drizzle } = require('drizzle-orm/pglite');
    const { sql } = require('drizzle-orm');
    const client = new PGlite();
    const db = drizzle(client);
    const r = await db.execute(sql`select 1 + 1 as two`);
    await client.close();
    return r.rows[0];
  });

  await check('fetch_job_api', async () => {
    const res = await fetch('https://remotive.com/api/remote-jobs?limit=3');
    const j = await res.json();
    return { status: res.status, jobs: (j.jobs || []).length };
  });

  await check('nodemailer_smtp_verify', async () => {
    const nodemailer = require('nodemailer');
    const t = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true });
    return { verified: await t.verify(), version: require('nodemailer/package.json').version };
  });

  await check('imap_tls_greeting', async () =>
    new Promise((resolve, reject) => {
      const s = tls.connect(993, 'imap.gmail.com', { servername: 'imap.gmail.com' }, () => {});
      s.setTimeout(10000, () => { s.destroy(); reject(new Error('timeout')); });
      s.once('data', d => { s.end(); resolve(d.toString().trim().slice(0, 60)); });
      s.once('error', reject);
    }));

  // Phase 1: the phone's Node 18 must reach Supabase through the IPv4 session pooler with TLS.
  // Read-only: version, latency and the migrated tables. DATABASE_URL is injected at build time (build.mjs).
  await check('pg_supabase', async () => {
    const url = process.env.SPIKE_DATABASE_URL;
    if (!url) return { skipped: 'built without SPIKE_DATABASE_URL' };
    const pg = require('pg');
    const pool = new pg.Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 15000, ssl: { rejectUnauthorized: false } });
    try {
      const t0 = Date.now();
      const v = await pool.query('select version() as v');
      const connectMs = Date.now() - t0;
      const times = [];
      for (let i = 0; i < 5; i++) { const t = Date.now(); await pool.query('select 1'); times.push(Date.now() - t); }
      const tables = await pool.query("select table_name from information_schema.tables where table_schema = 'public' order by 1");
      const users = await pool.query('select count(*)::int as n from users');
      return {
        host: new URL(url).hostname,
        server: String(v.rows[0].v).split(' on ')[0],
        connectMs,
        queryMs: times,
        tables: tables.rows.map(r => r.table_name),
        users: users.rows[0].n,
        pgVersion: require('pg/package.json').version,
      };
    } finally {
      await pool.end();
    }
  });

  await check('imapflow_connect', async () => {
    const { ImapFlow } = require('imapflow');
    const client = new ImapFlow({
      host: 'imap.gmail.com', port: 993, secure: true, logger: false,
      clientInfo: { name: 'JobBuddy Spïke' }, // exercises the \p{Diacritic} code path
      auth: { user: 'nobody@example.com', pass: 'not-a-real-password' },
    });
    try {
      await client.connect();
      return { unexpected: 'logged in' };
    } catch (e) {
      // Reaching Gmail's auth step proves TLS + IMAP protocol work; a login failure is the expected outcome.
      return { version: require('imapflow/package.json').version, reachedAuth: /auth|credential|login/i.test(String(e.message || e.responseText || e)), msg: String(e.message).slice(0, 80) };
    }
  });
}

function startServer() {
  const express = require('express');
  const app = express();
  app.get('/health', (_req, res) => res.json({ ok: true, node: process.version, server: 'express', version: require('express/package.json').version }));
  app.get('/jobs/:id', (req, res) => res.json({ id: req.params.id })); // exercises path-to-regexp v8 route parsing
  app.get('/spike', (_req, res) => res.json(results));
  app.get('/spike/rerun', async (_req, res) => { await runChecks(); res.json(results); });
  return new Promise(resolve => {
    const server = app.listen(PORT, '127.0.0.1', () => { log('listening', PORT); resolve(server); });
  });
}

(async () => {
  try {
    try {
      await startServer();
      rn.channel.send(JSON.stringify({ type: 'ready', port: PORT }));
    } catch (e) {
      log('server failed', e && e.stack);
      rn.channel.send(JSON.stringify({ type: 'fatal', error: 'server: ' + String(e) }));
    }
    await runChecks();
    rn.channel.send(JSON.stringify({ type: 'results', results }));
    fs.writeFileSync(path.join(rn.app.datadir(), 'spike-results.json'), JSON.stringify(results, null, 2));
  } catch (e) {
    log('fatal', e && e.stack);
    rn.channel.send(JSON.stringify({ type: 'fatal', error: String(e) }));
  }
})();
