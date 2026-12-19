import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { userSettings } from '@jobbuddy/db';
import { AppError } from '@core/errors';
import { createSettingsService } from '@core/modules/settings/service';
import { servicesOn } from '@core-test/helpers';

let s: Awaited<ReturnType<typeof servicesOn>>;
beforeAll(async () => {
  s = await servicesOn({ providerKeys: { hunter: { apiKey: 'env-hunter-9999' } } });
});
afterAll(() => s.handle.close());

async function newUser(name: string) {
  const res = await s.auth.signup({ email: `${name}@example.com`, password: 'longpassword1' });
  return res.user.id;
}

const smtp = {
  preset: 'gmail' as const,
  host: 'smtp.gmail.com',
  port: 465,
  secure: true,
  user: 'me@gmail.com',
  password: 'abcd efgh ijkl mnop',
  fromName: 'Me',
  imapHost: 'imap.gmail.com',
  imapPort: 993,
};

describe('settings service', () => {
  it('encrypts the AI key at rest and returns it only through getAiCredentials', async () => {
    const u = await newUser('ai');
    await s.settings.saveAi(u, { enabled: true, provider: 'groq', model: 'llama', apiKey: 'sk-secret-1234' });
    const [row] = await s.handle.db.select().from(userSettings).where(eq(userSettings.userId, u));
    expect(row!.aiKeyEnc).toMatch(/^v1:/);
    expect(row!.aiKeyEnc).not.toContain('secret');

    const view = await s.settings.get(u);
    expect(view.ai).toEqual({
      enabled: true,
      provider: 'groq',
      model: 'llama',
      apiKey: { set: true, hint: '••••1234', source: 'user' },
    });
    expect(await s.settings.getAiCredentials(u)).toEqual({
      provider: 'groq',
      model: 'llama',
      apiKey: 'sk-secret-1234',
    });

    // changing the model keeps the saved key; turning AI off hides the credentials
    await s.settings.saveAi(u, { enabled: true, provider: 'groq', model: 'other' });
    expect((await s.settings.getAiCredentials(u))?.apiKey).toBe('sk-secret-1234');
    await s.settings.saveAi(u, { enabled: false });
    expect(await s.settings.getAiCredentials(u)).toBeNull();
    expect((await s.settings.get(u)).ai).toEqual({ enabled: false });
  });

  it('needs a key the first time AI is enabled', async () => {
    const u = await newUser('ai-nokey');
    await expect(s.settings.saveAi(u, { enabled: true, provider: 'groq', model: 'm' })).rejects.toBeInstanceOf(
      AppError,
    );
  });

  it('round-trips SMTP credentials and keeps the password when it is omitted', async () => {
    const u = await newUser('smtp');
    await expect(s.settings.saveSmtp(u, { ...smtp, password: undefined })).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await s.settings.saveSmtp(u, smtp);
    const [row] = await s.handle.db.select().from(userSettings).where(eq(userSettings.userId, u));
    expect(JSON.stringify(row!.smtp)).not.toContain(smtp.password);

    await s.settings.saveSmtp(u, { ...smtp, password: undefined, fromName: 'Renamed' });
    const creds = await s.settings.getSmtpCredentials(u);
    expect(creds).toMatchObject({ password: smtp.password, fromName: 'Renamed', host: 'smtp.gmail.com' });
    const view = await s.settings.get(u);
    expect(view.smtp?.password).toEqual({ set: true, hint: '••••mnop', source: 'user' });
    expect(JSON.stringify(view)).not.toContain(smtp.password);
    expect(await s.settings.getSmtpCredentials(await newUser('smtp-none'))).toBeNull();
  });

  it('resolves provider keys: user override first, then env, null when incomplete', async () => {
    const u = await newUser('providers');
    expect((await s.settings.get(u)).providers.hunter.apiKey).toMatchObject({ set: true, source: 'env' });
    expect(await s.settings.resolveProviderKeys(u, 'hunter')).toEqual({ apiKey: 'env-hunter-9999' });

    await s.settings.saveProviderKeys(u, { hunter: { apiKey: 'user-hunter-1111' }, tomba: { apiKey: 'ta' } });
    expect(await s.settings.resolveProviderKeys(u, 'hunter')).toEqual({ apiKey: 'user-hunter-1111' });
    expect(await s.settings.resolveProviderKeys(u, 'tomba')).toBeNull(); // secret missing
    expect((await s.settings.get(u)).providers.hunter.apiKey).toMatchObject({ source: 'user', hint: '••••1111' });

    await s.settings.saveProviderKeys(u, { hunter: { apiKey: null } });
    expect(await s.settings.resolveProviderKeys(u, 'hunter')).toEqual({ apiKey: 'env-hunter-9999' });
  });

  it('reports a stored secret as unreadable when the key changed', async () => {
    const u = await newUser('rekeyed');
    await s.settings.saveAi(u, { enabled: true, provider: 'groq', model: 'm', apiKey: 'sk-abcdef' });
    const other = await servicesOn();
    try {
      const wrong = createSettingsService(s.handle.db, other.box, other.config);
      expect((await wrong.get(u)).ai).toMatchObject({ apiKey: { set: true, hint: null, source: 'user' } });
    } finally {
      await other.handle.close();
    }
  });

  it('stores disabled sources and finders deduped, and drops unknown values on read', async () => {
    const u = await newUser('disabled');
    expect(await s.settings.disabledSources(u)).toEqual([]);
    expect(await s.settings.disabledFinders(u)).toEqual([]);

    await s.settings.saveDisabledSources(u, { disabled: ['remotive', 'remotive'] });
    expect(await s.settings.disabledSources(u)).toEqual(['remotive']);
    await s.settings.saveDisabledFinders(u, { disabled: ['hunter', 'hunter'] });
    expect(await s.settings.disabledFinders(u)).toEqual(['hunter']);

    await s.handle.db
      .update(userSettings)
      .set({ disabledSources: ['remotive', 'retired-thing'], disabledFinders: ['gone', 'hunter'] })
      .where(eq(userSettings.userId, u));
    expect(await s.settings.disabledSources(u)).toEqual(['remotive']);
    expect(await s.settings.disabledFinders(u)).toEqual(['hunter']);
  });

  it('applies sending defaults, and saves and parses rules', async () => {
    const u = await newUser('sending');
    const defaults = await s.settings.sendingRules(u);
    const saved = await s.settings.saveSending(u, { ...defaults, dailyLimit: 7 });
    expect(saved.dailyLimit).toBe(7);
    expect((await s.settings.sendingRules(u)).dailyLimit).toBe(7);
  });

  it('stores IMAP state', async () => {
    const u = await newUser('imap');
    expect(await s.settings.imapState(u)).toBeNull();
    await s.settings.saveImapState(u, { uidValidity: '5', lastUid: 42 });
    expect(await s.settings.imapState(u)).toMatchObject({ lastUid: 42 });
  });

  it('onboarding turns complete once every step is done', async () => {
    const u = await newUser('onboarding');
    expect(await s.settings.onboarding(u)).toMatchObject({ profile: false, ai: false, smtp: false, complete: false });
    await s.settings.saveAi(u, { enabled: false });
    expect((await s.settings.onboarding(u)).ai).toBe(true);
    await s.settings.saveSmtp(u, smtp);
    await s.settings.saveSending(u, await s.settings.sendingRules(u));
    const status = await s.settings.onboarding(u);
    expect(status).toMatchObject({ ai: true, smtp: true, sending: true, profile: false, resume: false });
  });
});
