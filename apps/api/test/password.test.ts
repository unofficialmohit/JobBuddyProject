import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, signup, type TestApp } from '@api-test/helpers';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.cleanup());

const change = (access: string, body: unknown) =>
  t.http
    .post('/api/v1/account/password')
    .set('Authorization', `Bearer ${access}`)
    .send(body as object);

describe('change password', () => {
  it('needs a signed-in user', async () => {
    const res = await t.http
      .post('/api/v1/account/password')
      .send({ currentPassword: 'a', newPassword: 'b-long-enough' });
    expect(res.status).toBe(401);
  });

  it('switches the password, signs other sessions out and keeps this device on a fresh pair', async () => {
    const u = await signup(t, 'pw-ok');
    const other = await t.http.post('/api/v1/auth/login').send({ email: u.email, password: u.password });
    const res = await change(u.access, { currentPassword: u.password, newPassword: 'brand-new-secret' });
    expect(res.status).toBe(200);

    const oldLogin = await t.http.post('/api/v1/auth/login').send({ email: u.email, password: u.password });
    expect(oldLogin.status).toBe(401);
    const newLogin = await t.http.post('/api/v1/auth/login').send({ email: u.email, password: 'brand-new-secret' });
    expect(newLogin.status).toBe(200);

    const stale = await t.http.post('/api/v1/auth/refresh').send({ refreshToken: u.refresh });
    expect(stale.status).toBe(401);
    const otherRefresh = await t.http
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: other.body.tokens.refreshToken });
    expect(otherRefresh.status).toBe(401);
    const fresh = await t.http.post('/api/v1/auth/refresh').send({ refreshToken: res.body.tokens.refreshToken });
    expect(fresh.status).toBe(200);
  });

  it('reports a wrong current password under its field', async () => {
    const u = await signup(t, 'pw-wrong');
    const res = await change(u.access, { currentPassword: 'not-my-password', newPassword: 'brand-new-secret' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION');
    expect(res.body.error.message).toBe('Current password is incorrect');
    expect(res.body.error.details).toEqual([{ path: 'currentPassword', message: 'Current password is incorrect' }]);
    const still = await t.http.post('/api/v1/auth/login').send({ email: u.email, password: u.password });
    expect(still.status).toBe(200);
  });

  it('rejects a new password equal to the current one and weak ones', async () => {
    const u = await signup(t, 'pw-same');
    const same = await change(u.access, { currentPassword: u.password, newPassword: u.password });
    expect(same.status).toBe(400);
    expect(same.body.error.details[0].path).toBe('newPassword');
    const weak = await change(u.access, { currentPassword: u.password, newPassword: 'short' });
    expect(weak.status).toBe(400);
    expect(weak.body.error.details[0].path).toBe('newPassword');
  });
});
