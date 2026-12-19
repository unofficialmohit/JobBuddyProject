import type { Db } from '@jobbuddy/db';
import type { CoreConfig } from '@core/config';
import { createHttp, type FetchLike } from '@core/modules/jobs/http';
import { startJobScheduler, type SchedulerOptions } from '@core/modules/jobs/scheduler';
import { createJobsService } from '@core/modules/jobs/service';
import { createAuthService } from '@core/modules/auth/service';
import { createProfileService } from '@core/modules/profile/service';
import { createSettingsService } from '@core/modules/settings/service';
import { verifySmtp } from '@core/modules/settings/smtpCheck';
import { createSecretBox } from '@core/security/secrets';

export type CoreDeps = {
  /** replaces global fetch for job sources (tests use a fixture fetch, never the network) */
  fetch?: FetchLike;
  log?: (msg: string) => void;
};

/** Wires every service to one database + config. Same call on laptop, hosted server and phone. */
export function createCore(db: Db, config: CoreConfig, deps: CoreDeps = {}) {
  const box = createSecretBox(config.encryptionKey);
  const settings = createSettingsService(db, box, config);
  const profile = createProfileService(db);
  const log = deps.log ?? (msg => console.log(`[jobs] ${msg}`));
  const jobs = createJobsService(db, { http: createHttp({ fetch: deps.fetch }), profile, settings, log });
  return {
    auth: createAuthService(db, config),
    profile,
    settings,
    jobs,
    startScheduler: (opts: SchedulerOptions = {}) => startJobScheduler(jobs, { log, ...opts }),
    async testSmtp(userId: string) {
      const creds = await settings.getSmtpCredentials(userId);
      if (!creds) throw new Error('no smtp settings');
      await verifySmtp(creds);
    },
  };
}

export type Core = ReturnType<typeof createCore>;
