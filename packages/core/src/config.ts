import { PROVIDER_KEYS, type ProviderName } from '@jobbuddy/shared';
import { AppError } from '@core/errors';

/** Provider keys from .env, e.g. HUNTER_API_KEY, TOMBA_API_KEY + TOMBA_SECRET, ADZUNA_APP_ID … */
export type EnvProviderKeys = Partial<Record<ProviderName, Record<string, string>>>;

export type CoreConfig = {
  encryptionKey: Buffer; // 32 bytes
  jwtSecret: string;
  accessTokenTtlSec: number;
  refreshTokenTtlDays: number;
  providerKeys: EnvProviderKeys;
  /** optional Python scraper worker, e.g. http://127.0.0.1:4100 */
  scraper?: { url: string; token?: string; searxngUrl?: string; githubToken?: string };
};

/** env var name for a provider field: tomba.secret → TOMBA_SECRET, adzuna.appId → ADZUNA_APP_ID */
export function providerEnvName(provider: ProviderName, field: string): string {
  return `${provider}_${field.replace(/([A-Z])/g, '_$1')}`.toUpperCase();
}

/** Reads every provider key that is present in an env-like object. */
export function readProviderKeysFromEnv(env: Record<string, string | undefined>): EnvProviderKeys {
  const out: EnvProviderKeys = {};
  for (const [provider, fields] of Object.entries(PROVIDER_KEYS) as [ProviderName, readonly string[]][]) {
    for (const field of fields) {
      const value = env[providerEnvName(provider, field)]?.trim();
      if (value) (out[provider] ??= {})[field] = value;
    }
  }
  return out;
}

export function parseEncryptionKey(base64: string | undefined): Buffer {
  const key = base64 ? Buffer.from(base64, 'base64') : Buffer.alloc(0);
  if (key.length !== 32) {
    throw new AppError('INTERNAL', 'ENCRYPTION_KEY must be 32 bytes, base64 encoded (openssl rand -base64 32)', 500);
  }
  return key;
}
