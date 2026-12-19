import { parseEncryptionKey, readProviderKeysFromEnv, type CoreConfig } from '@jobbuddy/core';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required (pglite:./.data/jobbuddy-dev for local dev)'),
  AUTO_MIGRATE: z
    .enum(['true', 'false'])
    .optional()
    .transform(v => (v === undefined ? undefined : v === 'true')),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters (openssl rand -base64 48)'),
  ENCRYPTION_KEY: z.string().min(1, 'ENCRYPTION_KEY is required (openssl rand -base64 32)'),
  ACCESS_TOKEN_TTL_SEC: z.coerce.number().int().min(60).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).default(30),
  WEB_ORIGIN: z.string().default('http://localhost:3000'),
  /** background job refresh every 6 h for users with a profile; "off" disables it */
  JOBS_SCHEDULER: z.enum(['on', 'off']).default('on'),
  /** optional Python scraper worker (LinkedIn, Naukri, Wellfound, career pages, email scraping) */
  SCRAPER_URL: z.preprocess(v => v || undefined, z.url().optional()),
  SCRAPER_TOKEN: z.preprocess(v => v || undefined, z.string().optional()),
  SEARXNG_URL: z.preprocess(v => v || undefined, z.url().optional()),
  /** optional GitHub token: raises the API limit for the worker's commit-email and org-member lookups */
  GITHUB_TOKEN: z.preprocess(v => v || undefined, z.string().optional()),
  /** show this server's logs (and the Python worker's) in Settings → System. Logs are not per user: a shared hosted server should set this to off. */
  SYSTEM_LOGS: z.enum(['on', 'off']).default('on'),
  /** sends approved emails (every 30 s) and checks the inbox for replies (every 10 min); "off" disables both */
  OUTREACH_SCHEDULER: z.enum(['on', 'off']).default('on'),
});

export type ApiEnv = z.infer<typeof envSchema> & { core: CoreConfig };

export function loadEnv(source: Record<string, string | undefined> = process.env): ApiEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map(i => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment:\n${lines}`);
  }
  const env = parsed.data;
  return {
    ...env,
    core: {
      encryptionKey: parseEncryptionKey(env.ENCRYPTION_KEY),
      jwtSecret: env.JWT_SECRET,
      accessTokenTtlSec: env.ACCESS_TOKEN_TTL_SEC,
      refreshTokenTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
      providerKeys: readProviderKeysFromEnv(source),
      ...(env.SCRAPER_URL
        ? {
            scraper: {
              url: env.SCRAPER_URL,
              token: env.SCRAPER_TOKEN,
              searxngUrl: env.SEARXNG_URL,
              githubToken: env.GITHUB_TOKEN,
            },
          }
        : {}),
    },
  };
}
