import { afterEach, describe, expect, it } from 'vitest';
import type { CoreDeps } from '@jobbuddy/core';
import { systemStatusSchema, runtimeLogsSchema } from '@jobbuddy/shared';
import { captureLogs, createLogBuffer, createRedactor } from '@api/system/logs';
import { createTestApp, signup, type TestApp } from '@api-test/helpers';

/* The Python worker is faked through the injectable fetch: no request leaves the process. */
const onRealDb = !!process.env.TEST_DATABASE_URL;
const WORKER = 'http://127.0.0.1:4100';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const auth = (token: string) => ({ authorization: `Bearer ${token}` });

function workerFetch(mode: 'up' | 'down') {
  const seen: string[] = [];
  const fetch: NonNullable<CoreDeps['fetch']> = (url, init) => {
    seen.push(url);
    if (mode === 'down') return Promise.reject(new Error('connect ECONNREFUSED 127.0.0.1:4100'));
    const path = url.slice(WORKER.length);
    if (path === '/v1/health')
      return Promise.resolve(
        json({
          ok: true,
          version: '1.0.0',
          sources: [],
          startedAt: '2026-12-19T10:00:00Z',
          python: '3.14.2',
          scrapyVersion: '2.17.0',
        }),
      );
    if (path.startsWith('/v1/logs')) {
      expect(new Headers(init?.headers).get('x-scraper-token')).toBe('secret-token');
      if (init?.method === 'DELETE') return Promise.resolve(json({ nextAfter: 4 }));
      return Promise.resolve(
        json({
          lines: [{ seq: 4, at: '2026-12-19T10:00:01.000Z', level: 'warn', message: 'slow host' }],
          nextAfter: 4,
        }),
      );
    }
    return Promise.resolve(json({}, 404));
  };
  return { fetch, seen };
}

let t: TestApp | undefined;
afterEach(async () => {
  await t?.cleanup();
  t = undefined;
});

describe.skipIf(onRealDb)('system status', () => {
  it('needs a signed-in user', async () => {
    t = await createTestApp();
    expect((await t.http.get('/api/v1/system/status')).status).toBe(401);
    expect((await t.http.get('/api/v1/system/logs?runtime=node')).status).toBe(401);
  });

  it('reports the node server, and python as off without SCRAPER_URL', async () => {
    t = await createTestApp();
    const u = await signup(t);
    const res = await t.http.get('/api/v1/system/status').set(auth(u.access));
    expect(res.status).toBe(200);
    const body = systemStatusSchema.parse(res.body);
    expect(body.node).toMatchObject({ status: 'up', version: process.version.slice(1) });
    expect(body.node.memoryMb).toBeGreaterThan(0);
    expect(body.python).toEqual({ status: 'off' });
  });

  it('reports python as up with its versions', async () => {
    t = await createTestApp({}, { fetch: workerFetch('up').fetch }, { url: WORKER, token: 'secret-token' });
    const u = await signup(t);
    const res = await t.http.get('/api/v1/system/status').set(auth(u.access));
    expect(res.body.python).toEqual({
      status: 'up',
      startedAt: '2026-12-19T10:00:00Z',
      version: '3.14.2',
      workerVersion: '1.0.0',
      scrapyVersion: '2.17.0',
    });
  });

  it('reports python as down when the worker does not answer', async () => {
    t = await createTestApp({}, { fetch: workerFetch('down').fetch }, { url: WORKER });
    const u = await signup(t);
    const res = await t.http.get('/api/v1/system/status').set(auth(u.access));
    expect(res.body.python.status).toBe('down');
    expect(res.body.python.error).toContain('ECONNREFUSED');
  });
});

describe.skipIf(onRealDb)('system logs', () => {
  it('pages node logs with the after cursor', async () => {
    const logs = createLogBuffer();
    t = await createTestApp({}, {}, undefined, { logs });
    const u = await signup(t);
    // signing up is itself logged as a request; start from whatever is there now
    const base = logs.since(0).nextAfter;
    for (const n of [1, 2, 3]) logs.add('info', `line ${n}`);
    const first = runtimeLogsSchema.parse(
      (await t.http.get(`/api/v1/system/logs?runtime=node&after=${base}`).set(auth(u.access))).body,
    );
    expect(first.lines.map(l => l.message)).toEqual(['line 1', 'line 2', 'line 3']);
    expect(first).toMatchObject({ nextAfter: base + 3, reset: false, available: true });

    logs.add('error', 'line 4');
    const next = await t.http.get(`/api/v1/system/logs?runtime=node&after=${first.nextAfter}`).set(auth(u.access));
    expect(next.body.lines).toMatchObject([{ seq: base + 4, level: 'error', message: 'line 4' }]);
    expect(next.body.nextAfter).toBe(base + 4);

    const none = await t.http.get(`/api/v1/system/logs?runtime=node&after=${base + 4}`).set(auth(u.access));
    expect(none.body).toMatchObject({ lines: [], nextAfter: base + 4, reset: false });
    const restarted = await t.http.get('/api/v1/system/logs?runtime=node&after=5000').set(auth(u.access));
    expect(restarted.body).toMatchObject({ reset: true, nextAfter: base + 4 });
    expect(restarted.body.lines).toHaveLength(base + 4);
  });

  it('logs each API call with method, path, status and time, but not the log polls', async () => {
    const logs = createLogBuffer();
    t = await createTestApp({}, {}, undefined, { logs });
    const u = await signup(t);
    await t.http.get('/api/v1/jobs?token=abc').set(auth(u.access));
    await t.http.get('/api/v1/system/status').set(auth(u.access));
    await t.http.get('/api/v1/nope').set(auth(u.access));
    const messages = logs.since(0).lines.map(l => l.message);
    expect(messages.some(m => /^POST \/api\/v1\/auth\/signup 201 \d+ms$/.test(m))).toBe(true);
    expect(messages.some(m => /^GET \/api\/v1\/jobs 200 \d+ms$/.test(m))).toBe(true);
    expect(messages.some(m => /^GET \/api\/v1\/nope 404/.test(m))).toBe(true);
    expect(messages.join('\n')).not.toContain('token=abc');
    expect(messages.join('\n')).not.toContain('/system/');
    expect(logs.since(0).lines.find(l => l.message.includes('/nope'))?.level).toBe('warn');
  });

  it('rejects a bad runtime or cursor', async () => {
    t = await createTestApp();
    const u = await signup(t);
    expect((await t.http.get('/api/v1/system/logs?runtime=ruby').set(auth(u.access))).status).toBe(400);
    expect((await t.http.get('/api/v1/system/logs?runtime=node&after=-1').set(auth(u.access))).status).toBe(400);
  });

  it('python logs come from the worker', async () => {
    const worker = workerFetch('up');
    t = await createTestApp({}, { fetch: worker.fetch }, { url: WORKER, token: 'secret-token' });
    const u = await signup(t);
    const res = await t.http.get('/api/v1/system/logs?runtime=python&after=3').set(auth(u.access));
    expect(res.body).toMatchObject({ nextAfter: 4, available: true, reset: false });
    expect(res.body.lines[0].message).toBe('slow host');
    expect(worker.seen).toContain(`${WORKER}/v1/logs?after=3`);
  });

  it('python logs are unavailable when the worker is off or down', async () => {
    t = await createTestApp();
    let u = await signup(t);
    let res = await t.http.get('/api/v1/system/logs?runtime=python&after=2').set(auth(u.access));
    expect(res.body).toEqual({ lines: [], nextAfter: 2, reset: false, available: false });
    await t.cleanup();

    t = await createTestApp({}, { fetch: workerFetch('down').fetch }, { url: WORKER });
    u = await signup(t);
    res = await t.http.get('/api/v1/system/logs?runtime=python').set(auth(u.access));
    expect(res.body).toMatchObject({ lines: [], available: false });
  });

  it('clears node logs and keeps counting, so only fresh lines follow', async () => {
    const logs = createLogBuffer();
    t = await createTestApp({}, {}, undefined, { logs });
    const u = await signup(t);
    logs.add('info', 'old line');
    const cleared = await t.http.delete('/api/v1/system/logs?runtime=node').set(auth(u.access));
    expect(cleared.status).toBe(200);
    const { nextAfter } = cleared.body as { nextAfter: number };
    expect(nextAfter).toBeGreaterThan(0);
    logs.add('info', 'fresh line');
    for (const after of [0, nextAfter]) {
      const res = await t.http.get(`/api/v1/system/logs?runtime=node&after=${after}`).set(auth(u.access));
      expect(res.body).toMatchObject({ lines: [{ seq: nextAfter + 1, message: 'fresh line' }], reset: false });
    }
  });

  it('clears python logs through the worker, and says so when it cannot', async () => {
    const worker = workerFetch('up');
    t = await createTestApp({}, { fetch: worker.fetch }, { url: WORKER, token: 'secret-token' });
    let u = await signup(t);
    const res = await t.http.delete('/api/v1/system/logs?runtime=python').set(auth(u.access));
    expect(res.body).toEqual({ nextAfter: 4 });
    expect(worker.seen).toContain(`${WORKER}/v1/logs`);
    await t.cleanup();

    t = await createTestApp();
    u = await signup(t);
    expect((await t.http.delete('/api/v1/system/logs?runtime=python').set(auth(u.access))).status).toBe(409);
    expect((await t.http.get('/api/v1/system/logs/pdf?runtime=python').set(auth(u.access))).status).toBe(409);
  });

  it('exports the logs as a PDF file', async () => {
    const logs = createLogBuffer();
    t = await createTestApp({}, {}, undefined, { logs });
    const u = await signup(t);
    logs.add('error', 'something broke');
    const res = await t.http.get('/api/v1/system/logs/pdf?runtime=node').set(auth(u.access)).buffer(true);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="jobbuddy-node-logs-\d{4}-\d\d-\d\d-\d{4}\.pdf"$/,
    );
    expect((res.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('clearing and exporting need a signed-in user', async () => {
    t = await createTestApp();
    expect((await t.http.delete('/api/v1/system/logs?runtime=node')).status).toBe(401);
    expect((await t.http.get('/api/v1/system/logs/pdf?runtime=node')).status).toBe(401);
  });

  it('SYSTEM_LOGS=off answers 403 for both runtimes', async () => {
    t = await createTestApp({}, {}, undefined, { logsEnabled: false });
    const u = await signup(t);
    for (const runtime of ['node', 'python']) {
      const res = await t.http.get(`/api/v1/system/logs?runtime=${runtime}`).set(auth(u.access));
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('LOGS_DISABLED');
      const url = `/api/v1/system/logs?runtime=${runtime}`;
      expect((await t.http.delete(url).set(auth(u.access))).status).toBe(403);
      expect((await t.http.get(url.replace('?', '/pdf?')).set(auth(u.access))).status).toBe(403);
    }
    // status stays available
    expect((await t.http.get('/api/v1/system/status').set(auth(u.access))).status).toBe(200);
  });
});

describe('log buffer', () => {
  it('keeps only the newest 2000 lines', () => {
    const logs = createLogBuffer();
    for (let i = 1; i <= 2100; i++) logs.add('info', `n${i}`);
    const page = logs.since(0);
    expect(page.lines).toHaveLength(2000);
    expect(page.lines[0]?.message).toBe('n101');
    expect(page.nextAfter).toBe(2100);
  });

  it('redacts env secrets and common secret patterns before storing', () => {
    const logs = createLogBuffer();
    logs.redactor.addEnv({
      DATABASE_URL: 'postgres://app:dbpass99@db.example.com:5432/jobs',
      JWT_SECRET: 'jwt-secret-value-0123456789',
      ENCRYPTION_KEY: 'enc-key-value-abcdefghij',
      SCRAPER_TOKEN: 'scr-token-123456',
      STRIPE_API_KEY: 'sk_live_abcdef',
      SMTP_PASSWORD: 'mailpass-000',
      NODE_ENV: 'production',
      PORT: '4000',
    });
    const secrets = [
      'jwt-secret-value-0123456789',
      'enc-key-value-abcdefghij',
      'scr-token-123456',
      'sk_live_abcdef',
      'mailpass-000',
      'dbpass99',
      'hunter2pw',
      'abc.DEF-123',
      'conpw',
    ];
    logs.add('info', 'boot with jwt-secret-value-0123456789 and enc-key-value-abcdefghij');
    logs.add('error', 'db failed: postgres://app:dbpass99@db.example.com:5432/jobs');
    logs.add('info', 'worker said scr-token-123456 / sk_live_abcdef / mailpass-000');
    logs.add('warn', 'login password=hunter2pw&user=a, then {"password":"hunter2pw"}');
    logs.add('info', 'Authorization: Bearer abc.DEF-123');
    logs.add('info', 'mysql://root:conpw@localhost/x');
    const all = logs
      .since(0)
      .lines.map(l => l.message)
      .join('\n');
    for (const s of secrets) expect(all).not.toContain(s);
    expect(all).toContain('mysql://root:[redacted]@localhost/x'); // only the password goes
    expect(all).toContain('[redacted]');
  });

  it('does not blank out short or ordinary values', () => {
    const r = createRedactor();
    r.addEnv({ SOME_KEY: 'on', NODE_ENV: 'production' });
    expect(r.redact('on production on')).toBe('on production on');
  });

  it('captures console output (and still prints it) and can be undone', () => {
    const logs = createLogBuffer();
    const printed: string[] = [];
    const fake = {
      log: (...a: unknown[]) => void printed.push(`log:${a.join(' ')}`),
      info: (...a: unknown[]) => void printed.push(`info:${a.join(' ')}`),
      debug: (...a: unknown[]) => void printed.push(`debug:${a.join(' ')}`),
      warn: (...a: unknown[]) => void printed.push(`warn:${a.join(' ')}`),
      error: (...a: unknown[]) => void printed.push(`error:${a.join(' ')}`),
    };
    const restore = captureLogs(logs, { console: fake });
    fake.log('hello %s', 'world');
    fake.warn('careful');
    fake.error(new Error('bad').message, { code: 1 });
    expect(printed).toEqual(['log:hello %s world', 'warn:careful', 'error:bad [object Object]']);
    expect(logs.since(0).lines.map(l => [l.level, l.message])).toEqual([
      ['info', 'hello world'],
      ['warn', 'careful'],
      ['error', 'bad { code: 1 }'],
    ]);
    restore();
    fake.log('after');
    expect(logs.since(0).lines).toHaveLength(3);
  });
});
