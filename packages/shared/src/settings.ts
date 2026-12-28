import { z } from 'zod';
import { AI_PROVIDERS, PROVIDER_KEYS, SMTP_PRESET_NAMES, type ProviderName } from '@shared/enums';

/* ---------- AI ---------- */

/** Model suggestions per provider for the settings screen; any model id the provider accepts works. */
export const AI_SUGGESTED_MODELS: Record<(typeof AI_PROVIDERS)[number], string> = {
  gemini: 'gemini-flash-latest',
  claude: 'claude-opus-5-5',
  openai: 'gpt-5-mini',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'openrouter/auto',
  mistral: 'mistral-small-latest',
  deepseek: 'deepseek-chat',
};
export const aiSettingsSchema = z.discriminatedUnion('enabled', [
  z.object({ enabled: z.literal(false) }),
  z.object({
    enabled: z.literal(true),
    provider: z.enum(AI_PROVIDERS),
    model: z.string().trim().min(1).max(100),
    /** omit to keep the saved key */
    apiKey: z.string().trim().min(8).max(500).optional(),
  }),
]);
export type AiSettingsInput = z.infer<typeof aiSettingsSchema>;

/** Ask the provider which models a key can use; omit apiKey to use the saved key. */
export const aiModelsQuerySchema = z.object({
  provider: z.enum(AI_PROVIDERS),
  apiKey: z.string().trim().min(8).max(500).optional(),
});

/** Test a provider and model before saving them; omit apiKey to use the saved key. Empty body tests the saved settings. */
export const aiTestSchema = z
  .object({
    provider: z.enum(AI_PROVIDERS),
    model: z.string().trim().min(1).max(100),
    apiKey: z.string().trim().min(8).max(500).optional(),
  })
  .partial()
  .refine(b => !b.provider === !b.model, { message: 'Send provider and model together', path: ['model'] });
export type AiTestInput = z.infer<typeof aiTestSchema>;

/* ---------- SMTP / IMAP ---------- */
export const smtpSettingsSchema = z.object({
  preset: z.enum(SMTP_PRESET_NAMES),
  host: z.string().trim().min(1).max(200),
  port: z.number().int().min(1).max(65535),
  secure: z.boolean(),
  user: z.email().trim().toLowerCase(),
  /** App Password. Omit to keep the saved one. */
  password: z.string().min(1).max(200).optional(),
  fromName: z.string().trim().min(1).max(120),
  /** an empty field means no reply-to */
  replyTo: z
    .email()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  imapHost: z.string().trim().min(1).max(200),
  imapPort: z.number().int().min(1).max(65535),
});
export type SmtpSettingsInput = z.infer<typeof smtpSettingsSchema>;

/* ---------- Sending rules ---------- */
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM');
export const sendingRulesSchema = z
  .object({
    dailyLimit: z.number().int().min(1).max(200).default(20),
    minDelayMinutes: z.number().int().min(1).max(120).default(3),
    maxDelayMinutes: z.number().int().min(1).max(240).default(8),
    windowStart: hhmm.default('10:00'),
    windowEnd: hhmm.default('17:00'),
    weekdays: z.array(z.number().int().min(0).max(6)).min(1).default([1, 2, 3, 4, 5]),
    timezone: z.string().min(1).max(64).default('Asia/Kolkata'),
    followUps: z.array(z.number().int().min(1).max(60)).max(3).default([3, 7]),
    stopOnReply: z.boolean().default(true),
    /** do not email a second person at the same company within this many days */
    companyCooldownDays: z.number().int().min(0).max(365).default(30),
    /** a new account starts at 5 emails a day and adds 3 a day up to the daily limit, which mail providers trust more */
    warmUp: z.boolean().default(true),
  })
  .refine(r => r.minDelayMinutes <= r.maxDelayMinutes, {
    message: 'Minimum delay must be less than maximum delay',
    path: ['maxDelayMinutes'],
  })
  .refine(r => r.windowStart < r.windowEnd, { message: 'Window start must be before end', path: ['windowEnd'] });
export type SendingRulesInput = z.input<typeof sendingRulesSchema>;
export type SendingRules = z.output<typeof sendingRulesSchema>;

/* ---------- Job lists ---------- */
export const jobListSettingsSchema = z.object({
  /** leave out jobs that were emailed; a job the company posts again shows up again */
  hideEmailed: z.boolean(),
});
export type JobListSettings = z.infer<typeof jobListSettingsSchema>;

/* ---------- Provider API keys (Hunter, Tomba, Apollo, …) ---------- */
// Each field: string → set/replace, null → clear the user override (fall back to .env), omitted → keep.
const providerSchema = <F extends readonly string[]>(fields: F) =>
  z
    .object(
      Object.fromEntries(fields.map(f => [f, z.string().trim().min(1).max(500).nullable().optional()])) as {
        [K in F[number]]: z.ZodOptional<z.ZodNullable<z.ZodString>>;
      },
    )
    .optional();

export const providerKeysSchema = z.object(
  // Object.entries drops the literal keys; the runtime shape matches this type exactly.
  Object.fromEntries(
    Object.entries(PROVIDER_KEYS).map(([name, fields]) => [name, providerSchema(fields)]),
  ) as unknown as {
    [P in ProviderName]: ReturnType<typeof providerSchema<(typeof PROVIDER_KEYS)[P]>>;
  },
);
export type ProviderKeysInput = z.infer<typeof providerKeysSchema>;

/* ---------- What the API returns (never secrets) ---------- */
export type SecretState = { set: boolean; hint: string | null; source: 'user' | 'env' | null };

export type SettingsView = {
  ai: { enabled: false } | { enabled: true; provider: string; model: string; apiKey: SecretState };
  smtp: null | (Omit<SmtpSettingsInput, 'password'> & { password: SecretState });
  sending: SendingRules;
  jobs: JobListSettings;
  providers: Record<ProviderName, Record<string, SecretState>>;
};

export type OnboardingStatus = {
  profile: boolean;
  resume: boolean;
  ai: boolean; // configured or explicitly skipped
  smtp: boolean;
  sending: boolean;
  complete: boolean;
};
