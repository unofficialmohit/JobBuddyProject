import { and, eq, isNull } from 'drizzle-orm';
import {
  profiles,
  resumes,
  userSettings,
  type Db,
  type StoredImapState,
  type StoredProviderKeys,
  type StoredSmtp,
} from '@jobbuddy/db';
import {
  FETCH_SOURCES,
  type FetchSource,
  type EmailFinder,
  type EmailFindersInput,
  EMAIL_FINDERS,
  type JobListSettings,
  type JobSourcesInput,
  PROVIDER_KEYS,
  sendingRulesSchema,
  type AiSettingsInput,
  type OnboardingStatus,
  type ProviderKeysInput,
  type ProviderName,
  type SecretState,
  type SendingRules,
  type SendingRulesInput,
  type SettingsView,
  type SmtpSettingsInput,
  type AiProvider,
} from '@jobbuddy/shared';
import type { CoreConfig } from '@core/config';
import { AppError } from '@core/errors';
import { secretHint, type SecretBox } from '@core/security/secrets';

type SettingsRow = typeof userSettings.$inferSelect;

export type SmtpCredentials = Omit<StoredSmtp, 'passEnc'> & { password: string };

export function createSettingsService(db: Db, box: SecretBox, config: CoreConfig) {
  const userState = (enc: string | null | undefined): SecretState => {
    if (!enc) return { set: false, hint: null, source: null };
    try {
      return { set: true, hint: secretHint(box.decrypt(enc)), source: 'user' };
    } catch {
      return { set: true, hint: null, source: 'user' }; // unreadable (key changed) — UI asks to re-enter
    }
  };

  async function load(userId: string): Promise<SettingsRow | undefined> {
    const [row] = await db.select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1);
    return row;
  }

  async function upsert(userId: string, values: Partial<typeof userSettings.$inferInsert>) {
    await db
      .insert(userSettings)
      .values({ userId, ...values })
      .onConflictDoUpdate({ target: userSettings.userId, set: values });
  }

  const sendingOf = (row?: SettingsRow): SendingRules => sendingRulesSchema.parse(row?.sendingRules ?? {});

  return {
    async get(userId: string): Promise<SettingsView> {
      const row = await load(userId);

      const providers = {} as SettingsView['providers'];
      for (const [name, fields] of Object.entries(PROVIDER_KEYS) as [ProviderName, readonly string[]][]) {
        providers[name] = {};
        for (const field of fields) {
          const userEnc = row?.providerKeysEnc?.[name]?.[field];
          const envVal = config.providerKeys[name]?.[field];
          providers[name][field] = userEnc
            ? userState(userEnc)
            : envVal
              ? { set: true, hint: secretHint(envVal), source: 'env' }
              : { set: false, hint: null, source: null };
        }
      }

      const { passEnc, ...smtpRest } = row?.smtp ?? ({} as StoredSmtp);
      return {
        ai:
          row?.aiEnabled && row.aiProvider && row.aiModel
            ? { enabled: true, provider: row.aiProvider, model: row.aiModel, apiKey: userState(row.aiKeyEnc) }
            : { enabled: false },
        smtp: row?.smtp ? { ...smtpRest, password: userState(passEnc) } : null,
        sending: sendingOf(row),
        jobs: { hideEmailed: row?.hideEmailedJobs ?? false },
        providers,
      };
    },

    async saveAi(userId: string, input: AiSettingsInput): Promise<void> {
      if (!input.enabled) return upsert(userId, { aiEnabled: false });
      const row = await load(userId);
      if (!input.apiKey && !row?.aiKeyEnc) {
        throw new AppError('VALIDATION', 'Enter the API key for your AI provider.', 400, { field: 'apiKey' });
      }
      return upsert(userId, {
        aiEnabled: true,
        aiProvider: input.provider,
        aiModel: input.model,
        ...(input.apiKey ? { aiKeyEnc: box.encrypt(input.apiKey) } : {}),
      });
    },

    async saveSmtp(userId: string, input: SmtpSettingsInput): Promise<void> {
      const row = await load(userId);
      const passEnc = input.password ? box.encrypt(input.password) : row?.smtp?.passEnc;
      if (!passEnc) throw new AppError('VALIDATION', 'Enter your App Password.', 400, { field: 'password' });
      const { password: _omit, ...rest } = input;
      await upsert(userId, { smtp: { ...rest, passEnc } });
    },

    async saveSending(userId: string, input: SendingRulesInput): Promise<SendingRules> {
      const rules = sendingRulesSchema.parse(input);
      await upsert(userId, { sendingRules: rules });
      return rules;
    },

    /** Whether jobs the user already emailed are left out of the job lists. */
    async hidesEmailedJobs(userId: string): Promise<boolean> {
      return (await load(userId))?.hideEmailedJobs ?? false;
    },

    async saveJobList(userId: string, input: JobListSettings): Promise<void> {
      await upsert(userId, { hideEmailedJobs: input.hideEmailed });
    },

    async saveProviderKeys(userId: string, input: ProviderKeysInput): Promise<void> {
      const row = await load(userId);
      const next: StoredProviderKeys = structuredClone(row?.providerKeysEnc ?? {});
      for (const [provider, fields] of Object.entries(input)) {
        if (!fields) continue;
        for (const [field, value] of Object.entries(fields)) {
          if (value === undefined) continue;
          if (value === null) delete next[provider]?.[field];
          else (next[provider] ??= {})[field] = box.encrypt(value);
        }
        if (next[provider] && Object.keys(next[provider]).length === 0) delete next[provider];
      }
      await upsert(userId, { providerKeysEnc: next });
    },

    /** Decrypted SMTP credentials, for the mailer / IMAP poller only. */
    async getSmtpCredentials(userId: string): Promise<SmtpCredentials | null> {
      const smtp = (await load(userId))?.smtp;
      if (!smtp) return null;
      const { passEnc, ...rest } = smtp;
      return { ...rest, password: box.decrypt(passEnc) };
    },

    /** Decrypted AI key and model, or null when AI is off or not set up. */
    async getAiCredentials(userId: string): Promise<{ provider: AiProvider; model: string; apiKey: string } | null> {
      const row = await load(userId);
      if (!row?.aiEnabled || !row.aiProvider || !row.aiModel || !row.aiKeyEnc) return null;
      return { provider: row.aiProvider as AiProvider, model: row.aiModel, apiKey: box.decrypt(row.aiKeyEnc) };
    },

    async sendingRules(userId: string): Promise<SendingRules> {
      return sendingOf(await load(userId));
    },

    /** Job sources this user turned off. */
    async disabledSources(userId: string): Promise<FetchSource[]> {
      const list = (await load(userId))?.disabledSources ?? [];
      return list.filter((s): s is FetchSource => (FETCH_SOURCES as readonly string[]).includes(s));
    },

    async saveDisabledSources(userId: string, input: JobSourcesInput): Promise<void> {
      await upsert(userId, { disabledSources: [...new Set(input.disabled)] });
    },

    /** Email finders (discovery steps) this user turned off. */
    async disabledFinders(userId: string): Promise<EmailFinder[]> {
      const list = (await load(userId))?.disabledFinders ?? [];
      return list.filter((s): s is EmailFinder => (EMAIL_FINDERS as readonly string[]).includes(s));
    },

    async saveDisabledFinders(userId: string, input: EmailFindersInput): Promise<void> {
      await upsert(userId, { disabledFinders: [...new Set(input.disabled)] });
    },

    async imapState(userId: string): Promise<StoredImapState | null> {
      return (await load(userId))?.imapState ?? null;
    },

    async saveImapState(userId: string, state: StoredImapState): Promise<void> {
      await upsert(userId, { imapState: state });
    },

    /** User override first, then .env. Returns null if the provider isn't fully configured. */
    async resolveProviderKeys(userId: string, provider: ProviderName): Promise<Record<string, string> | null> {
      const userEnc = (await load(userId))?.providerKeysEnc?.[provider] ?? {};
      const out: Record<string, string> = {};
      for (const field of PROVIDER_KEYS[provider]) {
        const enc = userEnc[field];
        const value = enc ? box.decrypt(enc) : config.providerKeys[provider]?.[field];
        if (!value) return null;
        out[field] = value;
      }
      return out;
    },

    async onboarding(userId: string): Promise<OnboardingStatus> {
      const [row, [profile], [resume]] = await Promise.all([
        load(userId),
        db.select({ userId: profiles.userId }).from(profiles).where(eq(profiles.userId, userId)).limit(1),
        db
          .select({ id: resumes.id })
          .from(resumes)
          .where(and(eq(resumes.userId, userId), isNull(resumes.jobId)))
          .limit(1),
      ]);
      const status = {
        profile: !!profile,
        resume: !!resume,
        ai: row?.aiEnabled === false || (row?.aiEnabled === true && !!row.aiKeyEnc),
        smtp: !!row?.smtp,
        sending: !!row?.sendingRules,
      };
      return { ...status, complete: Object.values(status).every(Boolean) };
    },
  };
}
