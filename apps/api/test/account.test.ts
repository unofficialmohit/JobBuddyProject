import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, signup, type TestApp } from '@api-test/helpers';

const calls: { url: string; body: Record<string, unknown> }[] = [];
let aiStatus = 200;

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp(
    {},
    {
      fetch: (url, init) => {
        calls.push({
          url,
          body: JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as Record<string, unknown>,
        });
        return Promise.resolve(
          aiStatus === 200
            ? new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }), { status: 200 })
            : new Response('denied', { status: aiStatus }),
        );
      },
    },
  );
});
afterAll(() => t.cleanup());

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('account routes need a signed-in user', () => {
  it.each([
    ['get', '/api/v1/me'],
    ['post', '/api/v1/account/password'],
    ['get', '/api/v1/profile'],
    ['put', '/api/v1/profile'],
    ['get', '/api/v1/settings'],
    ['put', '/api/v1/settings/ai'],
    ['post', '/api/v1/settings/ai/test'],
    ['put', '/api/v1/settings/smtp'],
    ['post', '/api/v1/settings/smtp/test'],
    ['put', '/api/v1/settings/sending'],
    ['put', '/api/v1/settings/providers'],
  ] as const)('%s %s', async (method, url) => {
    const res = await t.http[method](url);
    expect(res.status).toBe(401);
  });
});

describe('profile', () => {
  it('is empty until saved, and a bad body is a VALIDATION error with field paths', async () => {
    const u = await signup(t, 'prof');
    const empty = await t.http.get('/api/v1/profile').set(auth(u.access));
    expect(empty.status).toBe(200);
    expect(empty.body.profile).toBeNull();

    const bad = await t.http.put('/api/v1/profile').set(auth(u.access)).send({ name: '', skills: [] });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION');
  });

  it('saves and flips the onboarding step', async () => {
    const u = await signup(t, 'prof-ok');
    const res = await t.http
      .put('/api/v1/profile')
      .set(auth(u.access))
      .send({
        name: 'Asha',
        designations: ['Backend Engineer'],
        skills: ['Node.js'],
        experienceMonths: 24,
        workModes: ['remote'],
        country: 'GB',
      });
    expect(res.status).toBe(200);
    expect(res.body.profile.country).toBe('gb');
    const me = await t.http.get('/api/v1/me').set(auth(u.access));
    expect(me.body.onboarding.profile).toBe(true);
  });

  it('keeps one user from seeing another user’s profile', async () => {
    const a = await signup(t, 'iso-a');
    const b = await signup(t, 'iso-b');
    await t.http
      .put('/api/v1/profile')
      .set(auth(a.access))
      .send({ name: 'A', designations: ['x'], skills: ['y'], experienceMonths: 1, workModes: ['remote'] });
    expect((await t.http.get('/api/v1/profile').set(auth(b.access))).body.profile).toBeNull();
  });
});

describe('AI test endpoint', () => {
  it('asks the user to set AI up first', async () => {
    const u = await signup(t, 'ai-none');
    const res = await t.http.post('/api/v1/settings/ai/test').set(auth(u.access));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SETUP_REQUIRED');
  });

  it('sends one prompt with the saved key (stubbed network) and returns the reply', async () => {
    const u = await signup(t, 'ai-ok');
    aiStatus = 200;
    await t.http
      .put('/api/v1/settings/ai')
      .set(auth(u.access))
      .send({ enabled: true, provider: 'groq', model: 'llama-x', apiKey: 'sk-test-0000' });
    calls.length = 0;
    const res = await t.http.post('/api/v1/settings/ai/test').set(auth(u.access));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, reply: 'OK' });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toContain('api.groq.com');
    expect(calls[0]!.body.model).toBe('llama-x');
  });

  it('tests a provider and model that are not saved yet', async () => {
    const u = await signup(t, 'ai-draft');
    aiStatus = 200;
    calls.length = 0;
    const res = await t.http
      .post('/api/v1/settings/ai/test')
      .set(auth(u.access))
      .send({ provider: 'groq', model: 'draft-model', apiKey: 'sk-test-draft' });
    expect(res.status).toBe(200);
    expect(calls[0]!.body.model).toBe('draft-model');
    expect((await t.http.get('/api/v1/settings').set(auth(u.access))).body.settings.ai.enabled).toBe(false);
  });

  it('reports a rejected key as AI_FAILED without leaking the key', async () => {
    const u = await signup(t, 'ai-bad');
    await t.http
      .put('/api/v1/settings/ai')
      .set(auth(u.access))
      .send({ enabled: true, provider: 'groq', model: 'm', apiKey: 'sk-test-leak-1234' });
    aiStatus = 401;
    const res = await t.http.post('/api/v1/settings/ai/test').set(auth(u.access));
    aiStatus = 200;
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.body.error.code).toBe('AI_FAILED');
    expect(res.body.error.message).toMatch(/rejected the API key/);
    expect(JSON.stringify(res.body)).not.toContain('sk-test-leak-1234');
  });
});

describe('SMTP test endpoint', () => {
  it('reports an unreachable server as SMTP_FAILED (local closed port, no internet)', async () => {
    const u = await signup(t, 'smtp-down');
    await t.http.put('/api/v1/settings/smtp').set(auth(u.access)).send({
      preset: 'custom',
      host: '127.0.0.1',
      port: 1,
      secure: false,
      user: 'me@example.com',
      password: 'secret-pass-word',
      fromName: 'Me',
      imapHost: '127.0.0.1',
      imapPort: 1,
    });
    const res = await t.http.post('/api/v1/settings/smtp/test').set(auth(u.access));
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('SMTP_FAILED');
    expect(res.body.error.message).toContain('127.0.0.1:1');
    expect(JSON.stringify(res.body)).not.toContain('secret-pass-word');
  });
});

describe('sending rules and provider keys', () => {
  it('saves valid rules and rejects inverted delays and windows', async () => {
    const u = await signup(t, 'rules');
    const ok = await t.http.put('/api/v1/settings/sending').set(auth(u.access)).send({ dailyLimit: 12 });
    expect(ok.status).toBe(200);
    expect(ok.body.settings.sending.dailyLimit).toBe(12);

    const delays = await t.http
      .put('/api/v1/settings/sending')
      .set(auth(u.access))
      .send({ minDelayMinutes: 10, maxDelayMinutes: 2 });
    expect(delays.status).toBe(400);
    const window = await t.http
      .put('/api/v1/settings/sending')
      .set(auth(u.access))
      .send({ windowStart: '18:00', windowEnd: '09:00' });
    expect(window.status).toBe(400);
    const limit = await t.http.put('/api/v1/settings/sending').set(auth(u.access)).send({ dailyLimit: 5000 });
    expect(limit.status).toBe(400);
    expect((await t.http.get('/api/v1/settings').set(auth(u.access))).body.settings.sending.dailyLimit).toBe(12);
  });

  it('stores provider keys per user, never returns them, and ignores unknown providers', async () => {
    const a = await signup(t, 'keys-a');
    const b = await signup(t, 'keys-b');
    const res = await t.http
      .put('/api/v1/settings/providers')
      .set(auth(a.access))
      .send({ hunter: { apiKey: 'hunter-secret-7777' } });
    expect(res.status).toBe(200);
    expect(res.body.settings.providers.hunter.apiKey).toEqual({ set: true, hint: '••••7777', source: 'user' });
    expect(JSON.stringify(res.body)).not.toContain('hunter-secret-7777');

    const other = await t.http.get('/api/v1/settings').set(auth(b.access));
    expect(other.body.settings.providers.hunter.apiKey.set).toBe(false);

    const unknown = await t.http
      .put('/api/v1/settings/providers')
      .set(auth(a.access))
      .send({ notaprovider: { apiKey: 'x' } });
    expect(unknown.status).toBe(200);
    expect(unknown.body.settings.providers).not.toHaveProperty('notaprovider');
  });
});

describe('change password', () => {
  it('rejects a wrong current password and keeps the old login working', async () => {
    const u = await signup(t, 'pw');
    const res = await t.http
      .post('/api/v1/account/password')
      .set(auth(u.access))
      .send({ currentPassword: 'not-the-password', newPassword: 'a-new-password-1' });
    expect(res.status).toBe(400);
    const login = await t.http.post('/api/v1/auth/login').send({ email: u.email, password: u.password });
    expect(login.status).toBe(200);
  });
});
