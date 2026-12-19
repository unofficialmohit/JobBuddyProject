import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, signup, type TestApp } from '@api-test/helpers';

const APP_PASSWORD = 'abcd efgh ijkl mnop';

const smtp = (email: string) => ({
  preset: 'gmail',
  host: 'smtp.gmail.com',
  port: 465,
  secure: true,
  user: email,
  password: APP_PASSWORD,
  fromName: 'Mohit',
  imapHost: 'imap.gmail.com',
  imapPort: 993,
});

const profile = {
  name: 'Mohit',
  designations: ['React Native Developer', 'React Native Developer', 'Full Stack Developer'],
  skills: ['React Native', 'TypeScript', 'Node.js'],
  experienceMonths: 36,
  cities: ['Mohali'],
  workModes: ['remote', 'hybrid'],
  salaryMin: 1200000,
  salaryMax: 2000000,
};

let t: TestApp;
// env keys simulate HUNTER_API_KEY / TOMBA_API_KEY+TOMBA_SECRET in .env
beforeAll(async () => {
  t = await createTestApp({
    hunter: { apiKey: 'env-hunter-key-123456' },
    tomba: { apiKey: 'ta_env_key_1234', secret: 'ts_env_secret_5678' },
  });
});
afterAll(() => t.cleanup());

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('profile', () => {
  it('saves and dedupes chips; validates salary range', async () => {
    const u = await signup(t, 'profile');
    const res = await t.http.put('/api/v1/profile').set(auth(u.access)).send(profile);
    expect(res.status).toBe(200);
    expect(res.body.profile.designations).toEqual(['React Native Developer', 'Full Stack Developer']);
    expect(res.body.profile.salaryCurrency).toBe('INR');

    const bad = await t.http
      .put('/api/v1/profile')
      .set(auth(u.access))
      .send({ ...profile, salaryMin: 9, salaryMax: 1 });
    expect(bad.status).toBe(400);

    const got = await t.http.get('/api/v1/profile').set(auth(u.access));
    expect(got.body.profile.skills).toEqual(profile.skills);
  });
});

describe('smtp settings (App Password encryption)', () => {
  it('stores the App Password encrypted and never returns it', async () => {
    const u = await signup(t, 'smtp');
    const res = await t.http.put('/api/v1/settings/smtp').set(auth(u.access)).send(smtp(u.email));
    expect(res.status).toBe(200);

    const view = res.body.settings.smtp;
    expect(view.password).toEqual({ set: true, hint: '••••mnop', source: 'user' });
    expect(JSON.stringify(res.body)).not.toContain(APP_PASSWORD);

    const raw = await t.rawSettings(u.userId);
    expect(raw?.smtp?.passEnc).toMatch(/^v1:[^:]+:[^:]+:[^:]+$/);
    expect(JSON.stringify(raw)).not.toContain(APP_PASSWORD);
  });

  it('keeps the saved password when the field is omitted, and requires it the first time', async () => {
    const u = await signup(t, 'smtpkeep');
    const { password: _p, ...noPassword } = smtp(u.email);
    const first = await t.http.put('/api/v1/settings/smtp').set(auth(u.access)).send(noPassword);
    expect(first.status).toBe(400);

    await t.http.put('/api/v1/settings/smtp').set(auth(u.access)).send(smtp(u.email));
    const before = (await t.rawSettings(u.userId))?.smtp?.passEnc;
    const update = await t.http
      .put('/api/v1/settings/smtp')
      .set(auth(u.access))
      .send({ ...noPassword, fromName: 'Mohit K' });
    expect(update.status).toBe(200);
    expect(update.body.settings.smtp.fromName).toBe('Mohit K');
    expect((await t.rawSettings(u.userId))?.smtp?.passEnc).toBe(before);
  });
});

describe('ai settings', () => {
  it('skip disables AI; enabling requires a key; key is encrypted', async () => {
    const u = await signup(t, 'ai');
    const skip = await t.http.put('/api/v1/settings/ai').set(auth(u.access)).send({ enabled: false });
    expect(skip.body.settings.ai).toEqual({ enabled: false });

    const noKey = await t.http
      .put('/api/v1/settings/ai')
      .set(auth(u.access))
      .send({ enabled: true, provider: 'gemini', model: 'gemini-flash' });
    expect(noKey.status).toBe(400);

    const ok = await t.http
      .put('/api/v1/settings/ai')
      .set(auth(u.access))
      .send({ enabled: true, provider: 'gemini', model: 'gemini-flash', apiKey: 'AIzaSy-test-key-0000wxyz' });
    expect(ok.body.settings.ai.apiKey).toEqual({ set: true, hint: '••••wxyz', source: 'user' });
    expect((await t.rawSettings(u.userId))?.aiKeyEnc).toMatch(/^v1:/);
  });
});

describe('provider keys (.env defaults + user overrides)', () => {
  it('shows .env keys as source env, user override wins, null clears back to env', async () => {
    const u = await signup(t, 'providers');
    const initial = (await t.http.get('/api/v1/settings').set(auth(u.access))).body.settings.providers;
    expect(initial.hunter.apiKey).toEqual({ set: true, hint: '••••3456', source: 'env' });
    expect(initial.tomba.secret.source).toBe('env');
    expect(initial.apollo.apiKey).toEqual({ set: false, hint: null, source: null });

    const set = await t.http
      .put('/api/v1/settings/providers')
      .set(auth(u.access))
      .send({ hunter: { apiKey: 'user-hunter-key-9999' }, apollo: { apiKey: 'user-apollo-key-abcd' } });
    expect(set.body.settings.providers.hunter.apiKey).toEqual({ set: true, hint: '••••9999', source: 'user' });
    expect(set.body.settings.providers.apollo.apiKey.source).toBe('user');

    const clear = await t.http
      .put('/api/v1/settings/providers')
      .set(auth(u.access))
      .send({ hunter: { apiKey: null } });
    expect(clear.body.settings.providers.hunter.apiKey.source).toBe('env');
    expect(clear.body.settings.providers.apollo.apiKey.source).toBe('user');
  });
});

describe('sending rules + onboarding', () => {
  it('applies defaults, validates ranges, and onboarding flips as steps complete', async () => {
    const u = await signup(t, 'onboard');
    const bad = await t.http
      .put('/api/v1/settings/sending')
      .set(auth(u.access))
      .send({ minDelayMinutes: 10, maxDelayMinutes: 2 });
    expect(bad.status).toBe(400);

    const ok = await t.http.put('/api/v1/settings/sending').set(auth(u.access)).send({ dailyLimit: 25 });
    expect(ok.body.settings.sending).toMatchObject({
      dailyLimit: 25,
      minDelayMinutes: 3,
      windowStart: '10:00',
      timezone: 'Asia/Kolkata',
    });

    await t.http.put('/api/v1/profile').set(auth(u.access)).send(profile);
    await t.http.put('/api/v1/settings/ai').set(auth(u.access)).send({ enabled: false });
    await t.http.put('/api/v1/settings/smtp').set(auth(u.access)).send(smtp(u.email));
    const me = await t.http.get('/api/v1/me').set(auth(u.access));
    expect(me.body.onboarding).toEqual({
      profile: true,
      resume: false,
      ai: true,
      smtp: true,
      sending: true,
      complete: false,
    });
  });
});
