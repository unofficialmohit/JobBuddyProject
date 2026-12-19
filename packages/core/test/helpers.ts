import crypto from 'node:crypto';
import { createDb, runMigrations } from '@jobbuddy/db';
import type { CoreConfig } from '@core/config';
import { createAuthService } from '@core/modules/auth/service';
import { createProfileService } from '@core/modules/profile/service';
import { createSettingsService } from '@core/modules/settings/service';
import { createSecretBox } from '@core/security/secrets';

export async function memoryDb() {
  const handle = createDb('pglite:memory');
  await runMigrations(handle);
  return handle;
}

function testConfig(over: Partial<CoreConfig> = {}): CoreConfig {
  return {
    encryptionKey: crypto.randomBytes(32),
    jwtSecret: crypto.randomBytes(48).toString('base64'),
    accessTokenTtlSec: 900,
    refreshTokenTtlDays: 30,
    providerKeys: {},
    ...over,
  };
}

export async function servicesOn(over: Partial<CoreConfig> = {}) {
  const handle = await memoryDb();
  const config = testConfig(over);
  const box = createSecretBox(config.encryptionKey);
  return {
    handle,
    config,
    box,
    auth: createAuthService(handle.db, config),
    profile: createProfileService(handle.db),
    settings: createSettingsService(handle.db, box, config),
  };
}
