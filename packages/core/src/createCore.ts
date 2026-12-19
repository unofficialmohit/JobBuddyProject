import type { Db } from '@jobbuddy/db';
import type { CoreConfig } from '@core/config';
import { createAuthService } from '@core/modules/auth/service';
import { createProfileService } from '@core/modules/profile/service';
import { createSettingsService } from '@core/modules/settings/service';
import { verifySmtp } from '@core/modules/settings/smtpCheck';
import { createSecretBox } from '@core/security/secrets';

/** Wires every service to one database + config. Same call on laptop, hosted server and phone. */
export function createCore(db: Db, config: CoreConfig) {
  const box = createSecretBox(config.encryptionKey);
  const settings = createSettingsService(db, box, config);
  return {
    auth: createAuthService(db, config),
    profile: createProfileService(db),
    settings,
    async testSmtp(userId: string) {
      const creds = await settings.getSmtpCredentials(userId);
      if (!creds) throw new Error('no smtp settings');
      await verifySmtp(creds);
    },
  };
}

export type Core = ReturnType<typeof createCore>;
