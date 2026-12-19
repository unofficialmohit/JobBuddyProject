export const WORK_MODES = ['remote', 'hybrid', 'office'] as const;
export type WorkMode = (typeof WORK_MODES)[number];

export const JOB_TYPES = ['full_time', 'contract', 'internship', 'part_time'] as const;
export type JobType = (typeof JOB_TYPES)[number];

export const SALARY_PERIODS = ['month', 'year'] as const;

export const AI_PROVIDERS = ['gemini', 'claude', 'openai', 'groq', 'openrouter', 'mistral', 'deepseek'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

/** Third-party data providers whose keys can come from .env and/or the user's settings. */
export const PROVIDER_KEYS = {
  // HR / email finders
  hunter: ['apiKey'],
  tomba: ['apiKey', 'secret'],
  apollo: ['apiKey'],
  getprospect: ['apiKey'],
  snov: ['clientId', 'clientSecret'],
  // job sources
  adzuna: ['appId', 'appKey'],
  // referer: the trusted origin registered with Careerjet, e.g. https://example.netlify.app
  careerjet: ['apiKey', 'referer'],
} as const;
export type ProviderName = keyof typeof PROVIDER_KEYS;
export const PROVIDER_NAMES = Object.keys(PROVIDER_KEYS) as ProviderName[];

export const SMTP_PRESETS = {
  gmail: { host: 'smtp.gmail.com', port: 465, secure: true, imapHost: 'imap.gmail.com', imapPort: 993 },
  outlook: { host: 'smtp.office365.com', port: 587, secure: false, imapHost: 'outlook.office365.com', imapPort: 993 },
  zoho: { host: 'smtp.zoho.in', port: 465, secure: true, imapHost: 'imap.zoho.in', imapPort: 993 },
} as const;
export const SMTP_PRESET_NAMES = [...(Object.keys(SMTP_PRESETS) as (keyof typeof SMTP_PRESETS)[]), 'custom'] as const;
export type SmtpPreset = (typeof SMTP_PRESET_NAMES)[number];
