import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, signup, type TestApp } from '@api-test/helpers';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.cleanup());

describe('auth', () => {
  it('health works', async () => {
    const res = await t.http.get('/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it('signs up, returns tokens, never returns the password hash', async () => {
    const res = await t.http.post('/api/v1/auth/signup').send({ email: t.email('A.User'), password: 'longpassword1' });
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe(t.email('a.user')); // normalized to lowercase
    expect(res.body.tokens.accessToken).toBeTypeOf('string');
    expect(res.body.tokens.refreshToken).toBeTypeOf('string');
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
  });

  it('rejects duplicate email and weak input', async () => {
    const u = await signup(t, 'dup');
    const dup = await t.http.post('/api/v1/auth/signup').send({ email: u.email, password: 'another-password' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_TAKEN');

    const weak = await t.http.post('/api/v1/auth/signup').send({ email: 'not-an-email', password: 'x' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe('VALIDATION');
  });

  it('logs in with the right password only', async () => {
    const u = await signup(t, 'login');
    const ok = await t.http.post('/api/v1/auth/login').send({ email: u.email, password: u.password });
    expect(ok.status).toBe(200);
    expect(ok.body.user.id).toBe(u.userId);

    const bad = await t.http.post('/api/v1/auth/login').send({ email: u.email, password: 'wrong-password' });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('INVALID_CREDENTIALS');

    const unknown = await t.http.post('/api/v1/auth/login').send({ email: t.email('nobody'), password: 'whatever1' });
    expect(unknown.status).toBe(401);
    expect(unknown.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('protects /me and returns onboarding status', async () => {
    expect((await t.http.get('/api/v1/me')).status).toBe(401);
    expect((await t.http.get('/api/v1/me').set('Authorization', 'Bearer garbage')).status).toBe(401);

    const u = await signup(t, 'me');
    const me = await t.http.get('/api/v1/me').set('Authorization', `Bearer ${u.access}`);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(u.email);
    expect(me.body.onboarding).toEqual({
      profile: false,
      resume: false,
      ai: false,
      smtp: false,
      sending: false,
      complete: false,
    });
  });

  it('rotates refresh tokens and revokes the login when an old token is reused', async () => {
    const u = await signup(t, 'refresh');
    const r1 = await t.http.post('/api/v1/auth/refresh').send({ refreshToken: u.refresh });
    expect(r1.status).toBe(200);
    const next = r1.body.tokens.refreshToken as string;
    expect(next).not.toBe(u.refresh);

    // reuse of the old token → rejected, and the newer token is revoked too
    const reuse = await t.http.post('/api/v1/auth/refresh').send({ refreshToken: u.refresh });
    expect(reuse.status).toBe(401);
    const afterReuse = await t.http.post('/api/v1/auth/refresh').send({ refreshToken: next });
    expect(afterReuse.status).toBe(401);
  });

  it('logout revokes the refresh token', async () => {
    const u = await signup(t, 'logout');
    expect((await t.http.post('/api/v1/auth/logout').send({ refreshToken: u.refresh })).status).toBe(204);
    expect((await t.http.post('/api/v1/auth/refresh').send({ refreshToken: u.refresh })).status).toBe(401);
  });
});
